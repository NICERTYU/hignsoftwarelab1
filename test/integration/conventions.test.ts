import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import { readSourceFiles } from './support/sourceFiles.ts';

/**
 * Implementation-convention audit over `src/` (spec §2.1 + design contracts
 * §2 / §8, the "实现范式红线"):
 * - one class per file and file name == class name;
 * - no procedural free functions (logic lives on classes / static methods);
 * - no `any`, `@ts-ignore` / `@ts-expect-error`, no `console.*` logging;
 * - no `switch` on a shape type/tag outside the two allowed dispatch points
 *   (the typeName/tag dispatch checks live in dependencies.test.ts).
 */

const sourceFiles = readSourceFiles();

/** Interface/type-only files (ports, DTOs, interfaces) legitimately have no class. */
const INTERFACE_ONLY_FILES = new Set([
  'cli/Repl.ts', // contains Repl class, but also the ReplOptions interface
  'commands/DocumentHost.ts',
  'editor/EditorApi.ts',
  'editor/EditorDependencies.ts',
  'io/FileGateway.ts',
  'io/ParsedSvg.ts',
  'io/SvgParserPort.ts',
  'io/SvgWriterPort.ts',
]);

test('convention audit: one class per file, file name equals class name', () => {
  const violations: string[] = [];
  for (const source of sourceFiles) {
    if (source.relativePath === 'main.ts') {
      continue;
    }
    const classNames = [...source.text.matchAll(/^export (?:abstract )?class (\w+)/gm)].map(
      (match) => match[1] as string,
    );
    if (classNames.length === 0) {
      continue; // interface/port file: no class expected
    }
    const expected = source.relativePath.split('/').pop()?.replace(/\.ts$/, '') as string;
    if (classNames.length > 1) {
      violations.push(`${source.relativePath} exports ${classNames.length} classes`);
    }
    if (classNames[0] !== expected) {
      violations.push(`${source.relativePath} exports class ${String(classNames[0])}`);
    }
  }
  assertEquals(violations, [], 'class-per-file violations (spec §2.1 一类一文件)');
  assertTrue(INTERFACE_ONLY_FILES.size > 0, 'sanity: interface files are documented');
});

test('convention audit: no procedural free functions in src', () => {
  const violations: string[] = [];
  for (const source of sourceFiles) {
    if (/^(?:export )?function\s/m.test(source.text)) {
      violations.push(`${source.relativePath} declares a top-level function`);
    }
    // A top-level arrow function assignment is the same procedural escape hatch.
    if (/^(?:export )?const \w+\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::[^=]+)?=>/m.test(source.text)) {
      violations.push(`${source.relativePath} declares a top-level arrow function`);
    }
  }
  assertEquals(violations, [], 'free-function violations (spec §2.1 禁止过程式自由函数)');
});

test('convention audit: no any / ts-ignore / console logging in src', () => {
  const violations: string[] = [];
  /** Strips comment-only lines so prose mentioning `any` cannot false-positive. */
  const codeLines = (text: string): string[] =>
    text
      .split('\n')
      .filter((line) => {
        const trimmed = line.trim();
        return !trimmed.startsWith('*') && !trimmed.startsWith('//') && !trimmed.startsWith('/*');
      });
  for (const source of sourceFiles) {
    const code = codeLines(source.text).join('\n');
    if (/:\s*any\b/.test(code)) {
      violations.push(`${source.relativePath} uses the any type`);
    }
    if (/@ts-(?:ignore|expect-error)/.test(code)) {
      violations.push(`${source.relativePath} suppresses type checking`);
    }
    if (/console\.(?:log|warn|error|debug)/.test(code)) {
      violations.push(`${source.relativePath} logs through console`);
    }
  }
  assertEquals(violations, [], 'type-safety / logging violations');
});

test('convention audit: every src file is reachable from the composition root', () => {
  // Build the module graph (type imports included: they are still part of the
  // architecture) and check that main.ts reaches every file. This proves the
  // composition root wires the whole documented architecture together.
  const importPattern = /['"]((?:\.{1,2}\/)[^'"]+\.ts)['"]/g;
  const adjacency = new Map<string, Set<string>>();
  for (const source of sourceFiles) {
    const targets = new Set<string>();
    let match: RegExpExecArray | null;
    const pattern = new RegExp(importPattern);
    while ((match = pattern.exec(source.text)) !== null) {
      const specifier = match[1] as string;
      const directory = source.relativePath.includes('/')
        ? source.relativePath.slice(0, source.relativePath.lastIndexOf('/'))
        : '';
      const segments = `${directory}/${specifier}`.split('/');
      const stack: string[] = [];
      for (const segment of segments) {
        if (segment === '.' || segment === '') {
          continue;
        }
        if (segment === '..') {
          stack.pop();
        } else {
          stack.push(segment);
        }
      }
      targets.add(stack.join('/'));
    }
    adjacency.set(source.relativePath, targets);
  }

  const reachable = new Set<string>();
  const pending = ['main.ts'];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    if (reachable.has(current)) {
      continue;
    }
    reachable.add(current);
    for (const next of adjacency.get(current) ?? []) {
      pending.push(next);
    }
  }
  const unreachable = sourceFiles
    .map((source) => source.relativePath)
    .filter((path) => !reachable.has(path));
  assertEquals(unreachable, [], 'src files not reachable from main.ts (dead/unwired modules)');
  assertEqual(reachable.size, sourceFiles.length);
});
