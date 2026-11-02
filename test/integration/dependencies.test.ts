import { posix } from 'node:path';
import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import { readSourceFiles } from './support/sourceFiles.ts';
import type { SourceFile } from './support/sourceFiles.ts';

/**
 * Dependency-direction audit over the real `src` directory's import graph
 * (design contracts §3 "模块与依赖方向（硬规则）" + §2 "import 必须写 .ts 后缀"):
 *
 * | importer  | may depend on                                        |
 * |-----------|------------------------------------------------------|
 * | domain    | domain                                               |
 * | commands  | domain, commands                                     |
 * | io        | domain, io                                           |
 * | editor    | domain, commands, io PORTS only                      |
 * | cli       | domain, editor (EditorApi only), cli                 |
 * | main.ts   | everything (composition root)                        |
 *
 * Also checked: no third-party/bare imports (only `node:` builtins), no
 * dangling relative imports, no circular imports between layers, and no
 * circular RUNTIME imports between files (type-only imports are erased and do
 * not count: the frozen `Shape` <-> `Container` interface pair is type-only one
 * way).
 */

type Layer = 'domain' | 'commands' | 'io' | 'editor' | 'cli' | 'root';

interface ParsedImport {
  readonly specifier: string;
  readonly typeOnly: boolean;
  /** The whole import statement, for failure messages. */
  readonly statement: string;
}

interface SourceImport {
  readonly importer: SourceFile;
  readonly layer: Layer;
  readonly parsed: ParsedImport;
  readonly targetPath: string | null; // resolved src-relative path for relative imports
  readonly targetLayer: Layer | 'node' | 'external';
}

const LAYERS: ReadonlyMap<string, Layer> = new Map([
  ['domain', 'domain'],
  ['commands', 'commands'],
  ['io', 'io'],
  ['editor', 'editor'],
  ['cli', 'cli'],
]);

/** Allowed importer -> target module edges (contract §3). */
const ALLOWED_EDGES: ReadonlyMap<Layer, readonly Layer[]> = new Map<Layer, readonly Layer[]>([
  ['root', ['domain', 'commands', 'io', 'editor', 'cli']],
  ['domain', ['domain']],
  ['commands', ['domain', 'commands']],
  ['io', ['domain', 'io']],
  ['editor', ['domain', 'commands', 'io', 'editor']],
  ['cli', ['domain', 'editor', 'cli']],
]);

/** The five io PORT files the editor is allowed to see; concrete io is forbidden. */
const IO_PORTS: ReadonlySet<string> = new Set([
  'io/FileAccessError.ts',
  'io/FileGateway.ts',
  'io/ParsedSvg.ts',
  'io/SvgParserPort.ts',
  'io/SvgWriterPort.ts',
]);

/** The CLI may only talk to the editor through its frozen `EditorApi` interface. */
const CLI_EDITOR_API = 'editor/EditorApi.ts';

function layerOf(source: SourceFile): Layer {
  const firstSegment = source.relativePath.split('/')[0] as string;
  if (!source.relativePath.includes('/')) {
    return 'root';
  }
  return LAYERS.get(firstSegment) ?? 'root';
}

/** Extracts every import statement of one file (single- or multi-line). */
function parseImports(source: SourceFile): ParsedImport[] {
  const imports: ParsedImport[] = [];
  let pending: string | null = null;
  for (const rawLine of source.text.split('\n')) {
    const line = rawLine.trim();
    if (pending === null) {
      if (!line.startsWith('import ') && line !== 'import') {
        continue;
      }
      pending = line;
    } else {
      pending = `${pending} ${line}`;
    }
    const match = pending.match(/['"]([^'"]+)['"]\s*;?\s*$/);
    if (match !== null) {
      imports.push({
        specifier: match[1] as string,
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

/** Resolves a relative specifier against the importer's src-relative path. */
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
  const layer = layerOf(source);
  for (const parsed of parseImports(source)) {
    if (parsed.specifier.startsWith('.')) {
      const targetPath = resolveRelative(source.relativePath, parsed.specifier);
      const targetLayer = layerOf(
        sourceByPath.get(targetPath) ?? { relativePath: targetPath, path: '', text: '' },
      );
      imports.push({ importer: source, layer, parsed, targetPath, targetLayer });
    } else if (parsed.specifier.startsWith('node:')) {
      imports.push({ importer: source, layer, parsed, targetPath: null, targetLayer: 'node' });
    } else {
      imports.push({ importer: source, layer, parsed, targetPath: null, targetLayer: 'external' });
    }
  }
}

function describe(edge: SourceImport): string {
  return `${edge.importer.relativePath} -> ${edge.parsed.specifier}`;
}

test('dependency audit: every src import resolves to an existing .ts file (explicit suffix)', () => {
  assertTrue(sourceFiles.length > 40, 'audit must actually read the whole src tree');
  for (const edge of imports) {
    if (edge.parsed.specifier.startsWith('.')) {
      assertTrue(
        edge.parsed.specifier.endsWith('.ts'),
        `${describe(edge)} must use an explicit .ts suffix (contract §2)`,
      );
      assertTrue(
        edge.targetPath !== null && sourceByPath.has(edge.targetPath),
        `${describe(edge)} resolves to a missing module ${String(edge.targetPath)}`,
      );
    }
  }
});

test('dependency audit: only Node builtins and project-relative imports (no third-party deps)', () => {
  for (const edge of imports) {
    if (edge.parsed.specifier.startsWith('node:')) {
      continue;
    }
    assertTrue(
      edge.parsed.specifier.startsWith('.'),
      `${describe(edge)} uses a non-relative, non-node: specifier`,
    );
  }
  // The concrete Node modules used by the implementation.
  const nodeSpecifiers = new Set(
    imports
      .filter((edge) => edge.parsed.specifier.startsWith('node:'))
      .map((edge) => edge.parsed.specifier),
  );
  assertEquals(
    [...nodeSpecifiers].sort(),
    ['node:fs', 'node:readline'],
    'only node:fs and node:readline may be imported by src',
  );
});

test('dependency audit: allowed module edges of contract §3 hold', () => {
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
    // Extra hard rules of the frozen contract.
    if (edge.layer === 'editor' && edge.targetLayer === 'io') {
      const target = edge.targetPath as string;
      if (!IO_PORTS.has(target)) {
        violations.push(`${describe(edge)} (editor must only import io PORTS, not ${target})`);
      }
    }
    if (edge.layer === 'cli' && edge.targetLayer === 'editor') {
      if (edge.targetPath !== CLI_EDITOR_API) {
        violations.push(`${describe(edge)} (cli must only import editor/EditorApi.ts)`);
      }
    }
  }
  assertEquals(violations, [], 'dependency-direction violations');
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
  assertEquals(cycles, [], 'circular module dependencies');
});

test('dependency audit: no circular runtime imports between files (type-only imports excluded)', () => {
  // Only value imports create runtime edges; `import type` is erased by Node's
  // type stripping (the frozen Shape <-> Container pair is type-only one way).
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

test('dependency audit: no `if/switch` dispatch on typeName outside the two allowed dispatch points', () => {
  // Spec §2.1: name-based dispatch is allowed only in CommandDispatcher
  // (command name) and ShapeFactory (shape type); elsewhere polymorphism rules.
  const typeNameComparison = /\.typeName\s*(?:===|!==|==|!=)/;
  const typeNameSwitch = /switch\s*\(\s*[^)]*\.typeName/;
  const tagSwitch = /switch\s*\(\s*(?:tag|type)\s*\)/;
  const offenders: string[] = [];
  for (const source of sourceFiles) {
    if (typeNameComparison.test(source.text) || typeNameSwitch.test(source.text)) {
      offenders.push(source.relativePath);
    }
    if (
      tagSwitch.test(source.text) &&
      source.relativePath !== 'domain/ShapeFactory.ts' &&
      source.relativePath !== 'cli/CommandDispatcher.ts'
    ) {
      offenders.push(`${source.relativePath} (switch on tag/type)`);
    }
  }
  assertEquals(offenders, [], 'type-name dispatch must be polymorphic outside the two dispatch points');
});
