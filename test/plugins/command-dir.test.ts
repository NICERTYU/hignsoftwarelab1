import { mkdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertIncludes, assertThrows, test } from '../harness.ts';
import { DirCommand } from '../../plugins/command-dir/src/DirCommand.ts';
import { DirCommandPlugin } from '../../plugins/command-dir/src/DirCommandPlugin.ts';
import { DirectoryReadError } from '../../plugins/command-dir/src/DirectoryReadError.ts';
import type { DirectoryEntry, DirectoryReader } from '../../plugins/command-dir/src/DirectoryReader.ts';
import { NodeFsDirectoryAdapter } from '../../plugins/command-dir/src/NodeFsDirectoryAdapter.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import type { CommandContext, CommandEditorPort } from '../../src/kernel/extensions/Command.ts';
import { TestSession } from '../integration/support/TestSession.ts';
import { createBuiltinRegistries } from '../support/builtinTestRegistries.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TMP_ROOT = join(REPO_ROOT, 'test', '.tmp', 'dir-command-tests');

class FakeDirectoryReader implements DirectoryReader {
  readonly #cwd: string;
  readonly #entries: readonly DirectoryEntry[];
  readonly #shouldFail: boolean;

  constructor(cwd: string, entries: readonly DirectoryEntry[], shouldFail = false) {
    this.#cwd = cwd;
    this.#entries = entries;
    this.#shouldFail = shouldFail;
  }

  getWorkingDirectory(): string {
    return this.#cwd;
  }

  listEntries(dirPath: string): readonly DirectoryEntry[] {
    if (this.#shouldFail) {
      throw new DirectoryReadError(dirPath);
    }
    return this.#entries;
  }
}

function makeUnusedContext(): CommandContext {
  return {
    editor: {} as CommandEditorPort,
    getDocument: () => null,
    requireDocument: () => {
      throw new Error('dir must not require a document');
    },
    formatTree: () => '',
    formatShow: () => '',
    formatHelp: () => '',
  };
}

test('dir (test double): mixed files/dirs, hidden items, skips . and .., stable ascending sort', () => {
  const reader = new FakeDirectoryReader('/virtual/work', [
    { name: 'package.json', kind: 'file' },
    { name: '..', kind: 'dir' },
    { name: 'plugins', kind: 'dir' },
    { name: '.env', kind: 'file' },
    { name: 'docs', kind: 'dir' },
    { name: '.', kind: 'dir' },
    { name: '.git', kind: 'dir' },
    { name: 'demo.svg', kind: 'file' },
    { name: 'latest', kind: 'symlink' },
  ]);
  const cmd = new DirCommand(reader);
  const first = cmd.execute([], makeUnusedContext());
  const second = cmd.execute([], makeUnusedContext());

  assertEqual(first, second);
  assertEquals(first.split('\n'), [
    '[DIR]  .git',
    '[DIR]  docs',
    '[DIR]  plugins',
    '[FILE]  .env',
    '[FILE]  demo.svg',
    '[FILE]  package.json',
    '[LINK]  latest',
  ]);
});

test('dir (test double): empty directory, read failure, and argument rejection', () => {
  const emptyCmd = new DirCommand(new FakeDirectoryReader('/virtual/empty', []));
  assertEqual(emptyCmd.execute([], makeUnusedContext()), '(empty directory)');

  const dotOnlyCmd = new DirCommand(
    new FakeDirectoryReader('/virtual/dots', [
      { name: '.', kind: 'dir' },
      { name: '..', kind: 'dir' },
    ]),
  );
  assertEqual(dotOnlyCmd.execute([], makeUnusedContext()), '(empty directory)');

  const failCmd = new DirCommand(new FakeDirectoryReader('/no/such/dir', [], true));
  assertThrows(() => failCmd.execute([], makeUnusedContext()), 'cannot read directory: /no/such/dir');
  assertThrows(() => emptyCmd.execute(['extra'], makeUnusedContext()), 'usage: dir');
});

test('dir (real NodeFsDirectoryAdapter): temp directory with dirs, files, hidden items, symlink, and non-recursive listing', () => {
  const fixtureDir = join(TMP_ROOT, 'real-fs');
  rmSync(fixtureDir, { recursive: true, force: true });
  mkdirSync(join(fixtureDir, 'docs', 'nested'), { recursive: true });
  mkdirSync(join(fixtureDir, 'plugins'), { recursive: true });
  mkdirSync(join(fixtureDir, '.hidden-dir'), { recursive: true });
  writeFileSync(join(fixtureDir, 'demo.svg'), '<svg/>', 'utf8');
  writeFileSync(join(fixtureDir, 'package.json'), '{}', 'utf8');
  writeFileSync(join(fixtureDir, '.hidden-file'), 'secret', 'utf8');
  writeFileSync(join(fixtureDir, 'docs', 'nested', 'deep.txt'), 'not listed', 'utf8');
  symlinkSync(join(fixtureDir, 'demo.svg'), join(fixtureDir, 'link.svg'));

  const adapter = new NodeFsDirectoryAdapter(() => fixtureDir);
  const cmd = new DirCommand(adapter);
  assertEquals(cmd.execute([], makeUnusedContext()).split('\n'), [
    '[DIR]  .hidden-dir',
    '[DIR]  docs',
    '[DIR]  plugins',
    '[FILE]  .hidden-file',
    '[FILE]  demo.svg',
    '[FILE]  package.json',
    '[LINK]  link.svg',
  ]);

  // Empty real directory
  const emptyDir = join(TMP_ROOT, 'empty-real');
  rmSync(emptyDir, { recursive: true, force: true });
  mkdirSync(emptyDir, { recursive: true });
  assertEqual(
    new DirCommand(new NodeFsDirectoryAdapter(() => emptyDir)).execute([], makeUnusedContext()),
    '(empty directory)',
  );

  // Missing real directory
  const missingDir = join(TMP_ROOT, 'missing-real');
  assertThrows(
    () => new DirCommand(new NodeFsDirectoryAdapter(() => missingDir)).execute([], makeUnusedContext()),
    `cannot read directory: ${missingDir}`,
  );
});

test('dir (integration): works before init/read, never mutates document or undo/redo history, absent when disabled', async () => {
  // Disabled -> unknown command
  const disabledSession = new TestSession();
  assertEquals(disabledSession.lines('dir'), ['error: unknown command: dir']);

  // Enabled with working fake reader & failing fake reader
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);
  const workingReader = new FakeDirectoryReader('/work', [
    { name: 'docs', kind: 'dir' },
    { name: 'demo.svg', kind: 'file' },
  ]);
  assertEqual(
    registrar.registerPlugin(new DirCommandPlugin(workingReader), DirCommandPlugin.MANIFEST),
    true,
  );

  const session = new TestSession(registries);
  assertIncludes(session.run('help'), 'dir');

  // Works without any document initialized
  assertEquals(session.lines('dir'), ['[DIR]  docs', '[FILE]  demo.svg']);

  // With document + edits + undo/redo: dir preserves document, undo stack, redo stack, and does NOT lock undo!
  session.runAll([
    'init 400 300',
    'create rect r1 0 0 10 10',
    'create rect r2 10 10 20 20',
    'undo', // r2 is on redo stack, r1 is on undo stack
  ]);
  const treeBefore = session.lines('tree');
  assertEquals(session.lines('dir'), ['[DIR]  docs', '[FILE]  demo.svg']);
  assertEquals(session.lines('tree'), treeBefore);
  assertEquals(session.lines('redo'), ['rect#r2 created']);
  assertEquals(session.lines('undo'), ['rect#r2 removed']);
  assertEquals(session.lines('undo'), ['rect#r1 removed']);

  // Failing dir also preserves document, undo/redo, and allows subsequent commands to succeed
  const failRegistries = createBuiltinRegistries();
  new PluginRegistrar(failRegistries).registerPlugin(
    new DirCommandPlugin(new FakeDirectoryReader('/bad/path', [], true)),
    DirCommandPlugin.MANIFEST,
  );
  const failSession = new TestSession(failRegistries);
  failSession.runAll(['init 200 100', 'create rect r1 0 0 5 5']);
  assertEquals(failSession.lines('dir'), ['error: cannot read directory: /bad/path']);
  assertEquals(failSession.lines('undo'), ['rect#r1 removed']);

  // Mode A (CodeAssembly) vs Mode B (PluginLoader) byte-identical output on the same fixed directory
  const fixedDir = join(TMP_ROOT, 'dual-assembly-dir');
  rmSync(fixedDir, { recursive: true, force: true });
  mkdirSync(join(fixedDir, 'alpha-dir'), { recursive: true });
  writeFileSync(join(fixedDir, 'zeta.svg'), '<svg/>', 'utf8');
  writeFileSync(join(fixedDir, '.dotfile'), 'x', 'utf8');

  const prevCwd = process.cwd();
  try {
    process.chdir(fixedDir);
    const runtimeA = await new CliApp().createRuntime({});
    const runtimeB = await new CliApp().createRuntime({
      configPath: join(REPO_ROOT, 'plugins.config.json'),
    });
    assertEqual(runtimeA.startupErrors.length, 0);
    assertEqual(runtimeB.startupErrors.length, 0);

    const outA = runtimeA.dispatcher.dispatch(['dir']);
    const outB = runtimeB.dispatcher.dispatch(['dir']);
    assertEqual(outA, outB);
    assertEquals(outA.split('\n'), [
      '[DIR]  alpha-dir',
      '[FILE]  .dotfile',
      '[FILE]  zeta.svg',
    ]);
  } finally {
    process.chdir(prevCwd);
  }
});
