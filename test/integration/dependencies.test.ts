import { posix } from 'node:path';
import { assertEquals, assertTrue, test } from '../harness.ts';
import { readSourceFiles } from './support/sourceFiles.ts';
import type { SourceFile } from './support/sourceFiles.ts';

/**
 * Phase 2 Microkernel + Plugin dependency-direction audit across `src/` and `plugins/<pkg>/src/`:
 *
 * - `kernel/domain`     -> kernel/domain
 * - `kernel/extensions` -> kernel/domain, kernel/extensions
 * - `kernel/registry`   -> kernel/domain, kernel/extensions, kernel/registry
 * - `kernel/commands`   -> kernel/domain, kernel/extensions, kernel/registry, kernel/commands
 * - `kernel/io`         -> kernel/domain, kernel/extensions, kernel/registry, kernel/io
 * - `kernel/editor`     -> kernel/domain, kernel/extensions, kernel/registry, kernel/commands, kernel/io PORTS only
 * - `kernel/cli`        -> kernel/domain, kernel/extensions, kernel/registry, kernel/editor/EditorApi.ts only, kernel/cli
 * - `host` / `main`     -> kernel/*, host/*, plugins/* (EXCEPT PluginLoader.ts must NEVER import plugins/*)
 * - `plugin:<pkg>`      -> ONLY kernel/domain, kernel/extensions, and its own `plugin:<pkg>` (NEVER kernel internals, host, or sibling plugins!)
 */

type Layer =
  | 'kernel/domain'
  | 'kernel/extensions'
  | 'kernel/registry'
  | 'kernel/commands'
  | 'kernel/io'
  | 'kernel/editor'
  | 'kernel/cli'
  | 'host'
  | 'plugin';

interface ParsedImport {
  readonly specifier: string;
  readonly typeOnly: boolean;
  readonly statement: string;
}

interface SourceImport {
  readonly importer: SourceFile;
  readonly layer: Layer;
  readonly pluginPkg: string | null;
  readonly parsed: ParsedImport;
  readonly targetPath: string | null;
  readonly targetLayer: Layer | 'node' | 'external';
  readonly targetPluginPkg: string | null;
}

const KERNEL_SUBLAYERS: ReadonlyMap<string, Layer> = new Map([
  ['domain', 'kernel/domain'],
  ['extensions', 'kernel/extensions'],
  ['registry', 'kernel/registry'],
  ['commands', 'kernel/commands'],
  ['io', 'kernel/io'],
  ['editor', 'kernel/editor'],
  ['cli', 'kernel/cli'],
]);

const ALLOWED_EDGES: ReadonlyMap<Layer, readonly Layer[]> = new Map<Layer, readonly Layer[]>([
  ['kernel/domain', ['kernel/domain']],
  ['kernel/extensions', ['kernel/domain', 'kernel/extensions']],
  ['kernel/registry', ['kernel/domain', 'kernel/extensions', 'kernel/registry']],
  ['kernel/commands', ['kernel/domain', 'kernel/extensions', 'kernel/registry', 'kernel/commands']],
  ['kernel/io', ['kernel/domain', 'kernel/extensions', 'kernel/registry', 'kernel/io']],
  [
    'kernel/editor',
    [
      'kernel/domain',
      'kernel/extensions',
      'kernel/registry',
      'kernel/commands',
      'kernel/io',
      'kernel/editor',
    ],
  ],
  [
    'kernel/cli',
    ['kernel/domain', 'kernel/extensions', 'kernel/registry', 'kernel/editor', 'kernel/cli'],
  ],
  [
    'host',
    [
      'kernel/domain',
      'kernel/extensions',
      'kernel/registry',
      'kernel/commands',
      'kernel/io',
      'kernel/editor',
      'kernel/cli',
      'host',
      'plugin',
    ],
  ],
  ['plugin', ['kernel/domain', 'kernel/extensions', 'plugin']],
]);

const IO_PORTS: ReadonlySet<string> = new Set([
  'src/kernel/io/FileAccessError.ts',
  'src/kernel/io/FileGateway.ts',
  'src/kernel/io/ParsedSvg.ts',
  'src/kernel/io/SvgParserPort.ts',
  'src/kernel/io/SvgWriterPort.ts',
]);

const CLI_EDITOR_API = 'src/kernel/editor/EditorApi.ts';

function classifyPath(relativePath: string): { layer: Layer; pluginPkg: string | null } {
  const parts = relativePath.split('/');
  if (parts[0] === 'plugins' && parts.length >= 2) {
    return { layer: 'plugin', pluginPkg: parts[1] as string };
  }
  if (parts[0] === 'src' && parts[1] === 'kernel' && parts.length >= 3) {
    const sub = KERNEL_SUBLAYERS.get(parts[2] as string);
    if (sub !== undefined) {
      return { layer: sub, pluginPkg: null };
    }
  }
  return { layer: 'host', pluginPkg: null };
}

function parseImports(source: SourceFile): ParsedImport[] {
  const imports: ParsedImport[] = [];
  let pending: string | null = null;
  for (const rawLine of source.text.split('\n')) {
    const line = rawLine.trim();
    if (pending === null) {
      if (
        !line.startsWith('import ') &&
        line !== 'import' &&
        !line.startsWith('export {') &&
        !line.startsWith('export type {') &&
        !line.startsWith('export *')
      ) {
        continue;
      }
      if (line.startsWith('export ') && !line.includes(' from ')) {
        continue;
      }
      pending = line;
    } else {
      pending = `${pending} ${line}`;
    }
    const match = pending.match(/from\s+['"]([^'"]+)['"]\s*;?\s*$|^import\s+['"]([^'"]+)['"]\s*;?\s*$/);
    if (match !== null) {
      imports.push({
        specifier: (match[1] ?? match[2]) as string,
        typeOnly: /^(?:import|export)\s+type\b/.test(pending),
        statement: pending,
      });
      pending = null;
    }
  }
  if (pending !== null) {
    throw new Error(`unterminated import statement in ${source.relativePath}: ${pending}`);
  }
  return imports;
}

function resolveRelative(importerPath: string, specifier: string): string {
  const directory = importerPath.includes('/')
    ? importerPath.slice(0, importerPath.lastIndexOf('/'))
    : '';
  return posix.normalize(posix.join(directory, specifier));
}

const sourceFiles = readSourceFiles();
const sourceByPath = new Map<string, SourceFile>(
  sourceFiles.map((source) => [source.relativePath, source]),
);

const imports: SourceImport[] = [];
for (const source of sourceFiles) {
  const { layer, pluginPkg } = classifyPath(source.relativePath);
  for (const parsed of parseImports(source)) {
    if (parsed.specifier.startsWith('.')) {
      const targetPath = resolveRelative(source.relativePath, parsed.specifier);
      const target = classifyPath(targetPath);
      imports.push({
        importer: source,
        layer,
        pluginPkg,
        parsed,
        targetPath,
        targetLayer: target.layer,
        targetPluginPkg: target.pluginPkg,
      });
    } else if (parsed.specifier.startsWith('node:')) {
      imports.push({
        importer: source,
        layer,
        pluginPkg,
        parsed,
        targetPath: null,
        targetLayer: 'node',
        targetPluginPkg: null,
      });
    } else {
      imports.push({
        importer: source,
        layer,
        pluginPkg,
        parsed,
        targetPath: null,
        targetLayer: 'external',
        targetPluginPkg: null,
      });
    }
  }
}

function describe(edge: SourceImport): string {
  return `${edge.importer.relativePath} -> ${edge.parsed.specifier}`;
}

test('dependency audit: every relative import resolves to an existing .ts file with explicit .ts suffix', () => {
  assertTrue(sourceFiles.length > 45, 'audit must read all src/ and plugins/*/src/ files');
  for (const edge of imports) {
    if (edge.parsed.specifier.startsWith('.')) {
      assertTrue(
        edge.parsed.specifier.endsWith('.ts'),
        `${describe(edge)} must use an explicit .ts suffix`,
      );
      assertTrue(
        edge.targetPath !== null && sourceByPath.has(edge.targetPath),
        `${describe(edge)} resolves to a missing module ${String(edge.targetPath)}`,
      );
    }
  }
});

test('dependency audit: only Node builtins and project-relative imports (zero third-party runtime deps)', () => {
  for (const edge of imports) {
    if (edge.parsed.specifier.startsWith('node:')) {
      continue;
    }
    assertTrue(
      edge.parsed.specifier.startsWith('.'),
      `${describe(edge)} uses a non-relative, non-node: specifier`,
    );
  }
});

test('dependency audit: microkernel, host, and plugin isolation boundaries hold', () => {
  const violations: string[] = [];
  for (const edge of imports) {
    if (edge.targetLayer === 'node') {
      continue;
    }
    if (edge.targetLayer === 'external') {
      violations.push(`${describe(edge)} (external module)`);
      continue;
    }
    const allowed = ALLOWED_EDGES.get(edge.layer) ?? [];
    if (!allowed.includes(edge.targetLayer)) {
      violations.push(`${describe(edge)} (${edge.layer} -> ${edge.targetLayer})`);
      continue;
    }
    if (edge.layer === 'kernel/editor' && edge.targetLayer === 'kernel/io') {
      if (!IO_PORTS.has(edge.targetPath as string)) {
        violations.push(`${describe(edge)} (editor must only import io PORTS)`);
      }
    }
    if (edge.layer === 'kernel/cli' && edge.targetLayer === 'kernel/editor') {
      if (edge.targetPath !== CLI_EDITOR_API) {
        violations.push(`${describe(edge)} (cli must only import EditorApi.ts)`);
      }
    }
    if (edge.layer === 'plugin' && edge.targetLayer === 'plugin') {
      if (edge.pluginPkg !== edge.targetPluginPkg) {
        violations.push(
          `${describe(edge)} (plugin ${String(edge.pluginPkg)} must not import sibling plugin ${String(edge.targetPluginPkg)})`,
        );
      }
    }
    if (edge.importer.relativePath === 'src/host/PluginLoader.ts' && edge.targetLayer === 'plugin') {
      violations.push(`${describe(edge)} (PluginLoader must never import concrete plugins)`);
    }
  }
  assertEquals(violations, [], 'dependency-direction violations');
});

test('dependency audit: PluginLoader has zero hardcoded plugin names or switch branches', () => {
  const loader = sourceByPath.get('src/host/PluginLoader.ts');
  assertTrue(loader !== undefined, 'PluginLoader.ts must exist');
  const text = (loader as SourceFile).text;
  assertTrue(!/\bswitch\s*\(/.test(text), 'PluginLoader must not use switch statements');
  for (const forbidden of ['shape-box', 'tree-star', 'command-stats', 'command-dir', 'builtin-shapes', 'builtin-commands']) {
    assertTrue(!text.includes(forbidden), `PluginLoader must not mention "${forbidden}"`);
  }
});

test('dependency audit: no circular layer dependencies', () => {
  const adjacency = new Map<Layer, Set<Layer>>();
  for (const layer of ALLOWED_EDGES.keys()) {
    adjacency.set(layer, new Set<Layer>());
  }
  for (const edge of imports) {
    if (edge.targetLayer === 'node' || edge.targetLayer === 'external') {
      continue;
    }
    if (edge.layer === edge.targetLayer) {
      continue;
    }
    (adjacency.get(edge.layer) as Set<Layer>).add(edge.targetLayer);
  }
  const visiting = new Set<Layer>();
  const visited = new Set<Layer>();
  const cycles: string[] = [];
  const visit = (layer: Layer, path: Layer[]): void => {
    if (visiting.has(layer)) {
      cycles.push([...path, layer].join(' -> '));
      return;
    }
    if (visited.has(layer)) {
      return;
    }
    visiting.add(layer);
    for (const next of adjacency.get(layer) ?? []) {
      visit(next, [...path, layer]);
    }
    visiting.delete(layer);
    visited.add(layer);
  };
  for (const layer of adjacency.keys()) {
    visit(layer, []);
  }
  assertEquals(cycles, [], 'circular layer dependencies');
});

test('dependency audit: no circular runtime imports between files (type-only imports excluded)', () => {
  const valueGraph = new Map<string, string[]>();
  for (const edge of imports) {
    if (edge.parsed.typeOnly || edge.targetPath === null) {
      continue;
    }
    const targets = valueGraph.get(edge.importer.relativePath) ?? [];
    targets.push(edge.targetPath);
    valueGraph.set(edge.importer.relativePath, targets);
  }

  const state = new Map<string, 'visiting' | 'done'>();
  const cycles: string[][] = [];
  const visit = (node: string, stack: string[]): void => {
    if (state.get(node) === 'visiting') {
      cycles.push([...stack, node]);
      return;
    }
    if (state.get(node) === 'done') {
      return;
    }
    state.set(node, 'visiting');
    for (const next of valueGraph.get(node) ?? []) {
      visit(next, [...stack, node]);
    }
    state.set(node, 'done');
  };
  for (const node of valueGraph.keys()) {
    visit(node, []);
  }
  assertEquals(
    cycles.map((cycle) => cycle.join(' -> ')),
    [],
    'circular runtime imports',
  );
});

test('dependency audit: kernel has zero name-based shape/command type dispatch', () => {
  const typeNameComparison = /\.typeName\s*(?:===|!==|==|!=)/;
  const typeNameSwitch = /switch\s*\(\s*[^)]*\.typeName/;
  const tagSwitch = /switch\s*\(\s*(?:tag|type)\s*\)/;
  const offenders: string[] = [];
  for (const source of sourceFiles) {
    if (!source.relativePath.startsWith('src/kernel/')) {
      continue;
    }
    if (typeNameComparison.test(source.text) || typeNameSwitch.test(source.text)) {
      offenders.push(source.relativePath);
    }
    if (tagSwitch.test(source.text)) {
      offenders.push(`${source.relativePath} (switch on tag/type)`);
    }
  }
  assertEquals(offenders, [], 'kernel must be free of concrete shape/tag branching');
});
