import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertIncludes, assertTrue, test } from '../harness.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { PluginLoader } from '../../src/host/PluginLoader.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import { KernelRegistries } from '../../src/kernel/registry/KernelRegistries.ts';
import { CapturingWritable } from '../integration/support/CapturingWritable.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const TMP_ROOT = join(REPO_ROOT, 'test', '.tmp', 'plugin-loader-tests');

function resetTmp(sub: string): string {
  const dir = join(TMP_ROOT, sub);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

function writePluginPackage(
  baseDir: string,
  relDir: string,
  pkgJson: Record<string, unknown>,
  entryCode: string,
): string {
  const dir = join(baseDir, relDir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'package.json'),
    JSON.stringify({ type: 'module', ...pkgJson }, null, 2),
    'utf8',
  );
  writeFileSync(join(dir, 'index.ts'), entryCode, 'utf8');
  return dir;
}

test('PluginLoader: reports error: invalid plugin config on bad JSON, invalid schema, or missing file', async () => {
  const dir = resetTmp('invalid-config');
  const badJsonPath = join(dir, 'bad.json');
  writeFileSync(badJsonPath, '{ not valid json', 'utf8');

  const badSchemaPath = join(dir, 'bad-schema.json');
  writeFileSync(badSchemaPath, JSON.stringify({ plugins: [{ module: 123 }] }), 'utf8');

  const missingPath = join(dir, 'does-not-exist.json');

  for (const configPath of [badJsonPath, badSchemaPath, missingPath]) {
    const registries = new KernelRegistries();
    const registrar = new PluginRegistrar(registries);
    const loader = new PluginLoader(registrar);
    await loader.loadFromConfig(configPath);
    assertEquals(registrar.errors, ['error: invalid plugin config']);
  }
});

test('PluginLoader: handles all four failure modes while continuing to load valid plugins', async () => {
  const dir = resetTmp('four-failures');

  // 1. Valid plugin A (loaded first)
  writePluginPackage(
    dir,
    'valid-a',
    { name: 'plugin-valid-a', main: './index.ts', contributes: { commands: ['ping'] } },
    `
    export default class PingPlugin {
      activate(ctx, options) {
        const tag = options?.tag ?? 'pong';
        ctx.registerCommand({
          name: 'ping',
          syntax: 'ping',
          description: 'returns pong',
          execute: () => String(tag),
        });
      }
    }
    `,
  );

  // 2. No default export
  writePluginPackage(
    dir,
    'no-default',
    { name: 'plugin-no-default', main: './index.ts', contributes: { commands: ['nope'] } },
    `export const helper = 42;\n`,
  );

  // 3. Manifest mismatch (declares 'declared-cmd' but registers 'actual-cmd' + 'extra-cmd')
  writePluginPackage(
    dir,
    'mismatch',
    { name: 'plugin-mismatch', main: './index.ts', contributes: { commands: ['declared-cmd'] } },
    `
    export default {
      activate(ctx) {
        ctx.registerCommand({
          name: 'actual-cmd',
          syntax: 'actual-cmd',
          description: 'mismatched command',
          execute: () => 'x',
        });
      }
    };
    `,
  );

  // 4. Activate throws AFTER registering a partial command -> must roll back!
  writePluginPackage(
    dir,
    'throws',
    { name: 'plugin-throws', main: './index.ts', contributes: { commands: ['partial-cmd'] } },
    `
    export default {
      activate(ctx) {
        ctx.registerCommand({
          name: 'partial-cmd',
          syntax: 'partial-cmd',
          description: 'should be rolled back',
          execute: () => 'rolled-back',
        });
        throw new Error('boom during init');
      }
    };
    `,
  );

  // 5. Disabled plugin (enabled: false) -> completely skipped even if missing
  // 6. Valid plugin B (loaded after failures)
  writePluginPackage(
    dir,
    'valid-b',
    { name: 'plugin-valid-b', main: './index.ts', contributes: { commands: ['echo-opt'] } },
    `
    export default {
      activate(ctx, options) {
        ctx.registerCommand({
          name: 'echo-opt',
          syntax: 'echo-opt',
          description: 'echoes option value',
          execute: () => String(options?.greeting ?? 'default'),
        });
      }
    };
    `,
  );

  const configPath = join(dir, 'plugins.config.json');
  writeFileSync(
    configPath,
    JSON.stringify(
      {
        plugins: [
          { module: './valid-a', options: { tag: 'custom-pong' } },
          { module: './missing-module' },
          { module: './no-default' },
          { module: './mismatch' },
          { module: './throws' },
          { module: './disabled-missing', enabled: false },
          { module: './valid-b', options: { greeting: 'hello-config' } },
        ],
      },
      null,
      2,
    ),
    'utf8',
  );

  const registries = new KernelRegistries();
  const registrar = new PluginRegistrar(registries);
  const loader = new PluginLoader(registrar);
  await loader.loadFromConfig(configPath);

  assertEqual(registrar.errors.length, 4);
  assertEqual(registrar.errors[0], 'error: plugin not found: ./missing-module');
  assertEqual(registrar.errors[1], 'error: plugin has no default export: ./no-default');
  assertIncludes(
    registrar.errors[2] as string,
    'error: plugin manifest mismatch: plugin-mismatch (declared: commands:[declared-cmd], registered: commands:[actual-cmd])',
  );
  assertEqual(
    registrar.errors[3],
    'error: plugin failed to activate: plugin-throws (boom during init)',
  );

  // Valid plugins A and B stayed loaded with their options; failed/mismatched registrations rolled back!
  assertEqual(registries.commands.has('ping'), true);
  assertEqual(registries.commands.has('echo-opt'), true);
  assertEqual(registries.commands.has('actual-cmd'), false);
  assertEqual(registries.commands.has('partial-cmd'), false);
});

test('PluginLoader: existing module with broken sub-dependency or eval error is NOT misreported as plugin not found', async () => {
  const dir = resetTmp('eval-error');

  writePluginPackage(
    dir,
    'broken-dep',
    { name: 'plugin-broken-dep', main: './index.ts', contributes: {} },
    `import './non-existent-internal-dep.ts';\nexport default { activate() {} };\n`,
  );

  writePluginPackage(
    dir,
    'top-level-throw',
    { name: 'plugin-top-throw', main: './index.ts', contributes: {} },
    `throw new Error('top-level crash');\nexport default { activate() {} };\n`,
  );

  const configPath = join(dir, 'plugins.config.json');
  writeFileSync(
    configPath,
    JSON.stringify({
      plugins: [{ module: './broken-dep' }, { module: './top-level-throw' }],
    }),
    'utf8',
  );

  const registries = new KernelRegistries();
  const registrar = new PluginRegistrar(registries);
  await new PluginLoader(registrar).loadFromConfig(configPath);

  assertEqual(registrar.errors.length, 2);
  assertTrue(
    (registrar.errors[0] as string).startsWith('error: plugin failed to activate: plugin-broken-dep ('),
    `expected failed to activate, got ${String(registrar.errors[0])}`,
  );
  assertTrue(
    !(registrar.errors[0] as string).includes('plugin not found'),
    'must not misreport sub-dependency failure as plugin not found',
  );
  assertEqual(
    registrar.errors[1],
    'error: plugin failed to activate: plugin-top-throw (top-level crash)',
  );
});

test('PluginRegistrar: duplicate registration rolls back entire failing plugin while keeping earlier plugins', () => {
  const registries = new KernelRegistries();
  const registrar = new PluginRegistrar(registries);

  const firstOk = registrar.registerPlugin(
    {
      activate(ctx) {
        ctx.registerCommand({
          name: 'alpha',
          syntax: 'alpha',
          description: 'first command',
          execute: () => 'a',
        });
      },
    },
    { name: 'first-plugin', contributes: { commands: ['alpha'] } },
  );
  assertEqual(firstOk, true);

  // Second plugin registers a brand-new decorator AND then duplicates command 'alpha'.
  // The brand-new decorator MUST be rolled back cleanly!
  const secondOk = registrar.registerPlugin(
    {
      activate(ctx) {
        ctx.registerTreeDecorator({
          name: 'should-rollback-dec',
          decorate: () => '(bad)',
        });
        ctx.registerCommand({
          name: 'alpha',
          syntax: 'alpha',
          description: 'duplicate command',
          execute: () => 'dup',
        });
      },
    },
    {
      name: 'second-plugin',
      contributes: { decorators: ['should-rollback-dec'], commands: ['alpha'] },
    },
  );

  assertEqual(secondOk, false);
  assertEquals(registrar.errors, ['error: duplicate registration: commands/alpha']);
  assertEqual(registries.commands.has('alpha'), true);
  assertEqual(registries.treeDecorators.has('should-rollback-dec'), false);
});

test('CliApp: continues starting REPL with built-in commands even when plugin config fails', async () => {
  const dir = resetTmp('cliapp-resilient');
  const configPath = join(dir, 'plugins.config.json');
  writeFileSync(configPath, JSON.stringify({ plugins: [{ module: './ghost-plugin' }] }), 'utf8');

  const output = new CapturingWritable();
  const input = Readable.from(['init 100 50\n', 'tree\n']);
  const app = new CliApp();
  await app.run(['--config', configPath], { input, output });

  assertIncludes(output.text, 'error: plugin not found: ./ghost-plugin\n');
  assertIncludes(output.text, 'svg> canvas 100x50 created\n');
  assertIncludes(output.text, 'svg> svg (100x50)\n');
});
