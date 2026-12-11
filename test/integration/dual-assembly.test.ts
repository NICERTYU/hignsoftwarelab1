import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertIncludes, assertNotIncludes, test } from '../harness.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { CapturingWritable } from './support/CapturingWritable.ts';
import { InMemoryFileGateway } from './support/TestSession.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const CONFIG_PATH = join(REPO_ROOT, 'plugins.config.json');
const OTHER_SVG = readFileSync(join(REPO_ROOT, 'examples', 'other.svg'), 'utf8');
const FIXED_WORKDIR = join(REPO_ROOT, 'test', '.tmp', 'dual-assembly-fixed-dir');

function prepareFixedWorkdir(): string {
  rmSync(FIXED_WORKDIR, { recursive: true, force: true });
  mkdirSync(join(FIXED_WORKDIR, 'docs'), { recursive: true });
  mkdirSync(join(FIXED_WORKDIR, 'plugins'), { recursive: true });
  writeFileSync(join(FIXED_WORKDIR, '.hidden'), 'keep', 'utf8');
  writeFileSync(join(FIXED_WORKDIR, 'demo.svg'), '<svg/>', 'utf8');
  writeFileSync(join(FIXED_WORKDIR, 'package.json'), '{}', 'utf8');
  return FIXED_WORKDIR;
}

async function replayTranscript(
  transcriptFile: string,
  mode: 'code' | 'config' | 'no-plugins',
): Promise<string> {
  const script = readFileSync(join(REPO_ROOT, 'doc', 'transcript', transcriptFile), 'utf8');
  const gateway = new InMemoryFileGateway();
  gateway.files.set('other.svg', OTHER_SVG);
  const output = new CapturingWritable();
  const input = Readable.from([script]);

  const app = new CliApp();
  const runtime = await app.createRuntime({
    configPath: mode === 'config' ? CONFIG_PATH : undefined,
    noPlugins: mode === 'no-plugins',
    fileGateway: gateway,
    repl: { input, output },
  });
  assertEqual(runtime.startupErrors.length, 0);
  await runtime.repl.run();
  return output.text;
}

test('dual assembly: Mode A (code) and Mode B (config) produce byte-identical output on cli-1.txt, cli-box.txt, and cli-plugins.txt', async () => {
  const workdir = prepareFixedWorkdir();
  const prevCwd = process.cwd();
  try {
    process.chdir(workdir);
    for (const file of ['cli-1.txt', 'cli-box.txt', 'cli-plugins.txt']) {
      const outA = await replayTranscript(file, 'code');
      const outB = await replayTranscript(file, 'config');
      assertEqual(outA, outB, `Mode A vs Mode B output mismatch on ${file}`);
    }
  } finally {
    process.chdir(prevCwd);
  }
});

test('dual assembly: cli-plugins.txt exercises dir, stats, box, and modified-star cleanly without modifying fixed workdir', async () => {
  const workdir = prepareFixedWorkdir();
  const prevCwd = process.cwd();
  try {
    process.chdir(workdir);
    const outA = await replayTranscript('cli-plugins.txt', 'code');
    const outB = await replayTranscript('cli-plugins.txt', 'config');
    assertEqual(outA, outB);
    assertIncludes(outA, '[DIR]  docs\n[DIR]  plugins\n[FILE]  .hidden\n[FILE]  demo.svg\n[FILE]  package.json');
    assertIncludes(outA, 'rect: 1  text: 1  line: 1  (total 3, containers 2)');
    assertIncludes(outA, 'g#n1 (box) *');
    assertIncludes(outA, 'rect#n1-rect   x=120 y=100 w=160 h=60 fill=#f5a623 *');
  } finally {
    process.chdir(prevCwd);
  }
});

test('baseline compatibility: --no-plugins matches Phase 1 baseline on cli-1.txt (zero stars/decorators, unknown optional plugins)', async () => {
  const baseline = await replayTranscript('cli-1.txt', 'no-plugins');
  assertIncludes(baseline, 'svg (800x600)\n├── rect#bg     x=0 y=0 w=800 h=600 fill=#ffffff\n');
  assertIncludes(baseline, 'saved to demo.svg (5 elements)\n');
  assertIncludes(baseline, 'warning: assigned id rect1 to unnamed <rect>\nread other.svg (7 elements)\n');
  assertNotIncludes(baseline, 'svg (800x600) *');
  assertNotIncludes(baseline, '(box)');

  // Verify optional plugins are truly absent in --no-plugins mode
  const app = new CliApp();
  const runtime = await app.createRuntime({ noPlugins: true });
  assertEqual(runtime.registries.commands.has('stats'), false);
  assertEqual(runtime.registries.commands.has('dir'), false);
  assertEqual(runtime.registries.shapeFactory.hasType('box'), false);
  assertEqual(runtime.registries.treeDecorators.list().length, 0);
});
