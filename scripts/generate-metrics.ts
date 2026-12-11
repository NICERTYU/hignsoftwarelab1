import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

/**
 * Generates `docs/metrics/metrics-report.md` and `docs/metrics/metrics.json`
 * directly from git history (`final` vs current target ref / working tree).
 *
 * Metrics scope (per Lab1 Phase 2 §7):
 * - CLI code split strictly into three categories:
 *   1. 内核 (Kernel): `src/kernel/**` (in `final`: `src/{domain,commands,io,editor,cli}/**`)
 *   2. 装配处 (Assembly): `src/host/**` and `src/main.ts` (in `final`: `src/main.ts`)
 *   3. 插件 (Plugins): `plugins/<pkg>/src/**`
 * - VSCode extension (`vscode-svg-extension/src/**`) and DSH plugin (`dsh-plugin/src/**`)
 *   are reported in separate tables and excluded from the CLI refactoring delta.
 * - `node_modules/`, `dist/`, `out/`, and tests are excluded.
 */

type CliCategory = 'kernel' | 'assembly' | 'plugins';

interface FileMetrics {
  readonly path: string;
  readonly category: CliCategory | 'vscode' | 'dsh';
  readonly responsibility: string;
  readonly totalLines: number;
  readonly codeLines: number;
  readonly cyclomaticComplexity: number;
  readonly functionCount: number;
}

interface CategorySummary {
  readonly files: number;
  readonly totalLines: number;
  readonly codeLines: number;
  readonly cyclomaticComplexity: number;
  readonly functionCount: number;
}

interface SnapshotSummary {
  readonly ref: string;
  readonly cliFiles: readonly FileMetrics[];
  readonly vscodeFiles: readonly FileMetrics[];
  readonly dshFiles: readonly FileMetrics[];
  readonly cliByCategory: Record<CliCategory, CategorySummary>;
  readonly cliTotal: CategorySummary;
}

const REPO_ROOT = fileURLToPath(new URL('../', import.meta.url));
const METRICS_DIR = join(REPO_ROOT, 'docs', 'metrics');

function git(args: readonly string[]): string {
  return execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' });
}

function classifyCliPath(filePath: string): CliCategory | null {
  if (filePath.startsWith('plugins/') && filePath.includes('/src/') && filePath.endsWith('.ts')) {
    return 'plugins';
  }
  if (filePath === 'src/main.ts' || filePath.startsWith('src/host/')) {
    return 'assembly';
  }
  if (filePath.startsWith('src/kernel/')) {
    return 'kernel';
  }
  // Phase 1 (`final`) layout before microkernel extraction:
  if (
    filePath.startsWith('src/domain/') ||
    filePath.startsWith('src/commands/') ||
    filePath.startsWith('src/io/') ||
    filePath.startsWith('src/editor/') ||
    filePath.startsWith('src/cli/')
  ) {
    return 'kernel';
  }
  return null;
}

function countCodeLines(text: string): { totalLines: number; codeLines: number } {
  const lines = text.split(/\r?\n/);
  const totalLines = lines.length > 0 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;
  let codeLines = 0;
  let inBlockComment = false;
  for (const raw of lines) {
    const line = raw.trim();
    if (line.length === 0) {
      continue;
    }
    if (inBlockComment) {
      if (line.includes('*/')) {
        inBlockComment = false;
      }
      continue;
    }
    if (line.startsWith('/*')) {
      if (!line.includes('*/')) {
        inBlockComment = true;
      }
      continue;
    }
    if (line.startsWith('//') || line.startsWith('*')) {
      continue;
    }
    codeLines += 1;
  }
  return { totalLines, codeLines };
}

function computeCyclomaticComplexity(filePath: string, text: string): {
  cyclomaticComplexity: number;
  functionCount: number;
} {
  const sourceFile = ts.createSourceFile(filePath, text, ts.ScriptTarget.ES2023, true);
  let totalComplexity = 0;
  let functionCount = 0;

  const isFunctionLike = (node: ts.Node): boolean =>
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isGetAccessorDeclaration(node) ||
    ts.isSetAccessorDeclaration(node) ||
    ts.isConstructorDeclaration(node) ||
    ts.isFunctionExpression(node) ||
    ts.isArrowFunction(node);

  const countBranches = (node: ts.Node): number => {
    let branches = 0;
    const visit = (current: ts.Node): void => {
      if (current !== node && isFunctionLike(current)) {
        return; // Nested functions are counted separately.
      }
      if (
        ts.isIfStatement(current) ||
        ts.isForStatement(current) ||
        ts.isForInStatement(current) ||
        ts.isForOfStatement(current) ||
        ts.isWhileStatement(current) ||
        ts.isDoStatement(current) ||
        ts.isCatchClause(current) ||
        ts.isConditionalExpression(current)
      ) {
        branches += 1;
      } else if (ts.isCaseClause(current)) {
        branches += 1;
      } else if (ts.isBinaryExpression(current)) {
        const op = current.operatorToken.kind;
        if (
          op === ts.SyntaxKind.AmpersandAmpersandToken ||
          op === ts.SyntaxKind.BarBarToken ||
          op === ts.SyntaxKind.QuestionQuestionToken
        ) {
          branches += 1;
        }
      }
      ts.forEachChild(current, visit);
    };
    ts.forEachChild(node, visit);
    return branches;
  };

  const walkAll = (node: ts.Node): void => {
    if (isFunctionLike(node)) {
      functionCount += 1;
      totalComplexity += 1 + countBranches(node);
    }
    ts.forEachChild(node, walkAll);
  };

  walkAll(sourceFile);
  if (functionCount === 0) {
    // Module-level script (e.g. `src/main.ts` or interface file): base 1 + top-level branches.
    totalComplexity = 1 + countBranches(sourceFile);
  }
  return { cyclomaticComplexity: totalComplexity, functionCount };
}

function extractResponsibility(text: string, fallbackPath: string): string {
  const jsdocMatch = text.match(/\/\*\*([\s\S]*?)\*\//);
  if (jsdocMatch !== null && jsdocMatch[1] !== undefined) {
    const cleaned = jsdocMatch[1]
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*\*\s?/, '').trim())
      .filter((line) => line.length > 0 && !line.startsWith('@'));
    if (cleaned.length > 0) {
      const sentence = cleaned[0] as string;
      return sentence.length > 90 ? `${sentence.slice(0, 87)}...` : sentence;
    }
  }
  return `Module ${fallbackPath.split('/').pop() ?? fallbackPath}`;
}

function summarize(files: readonly FileMetrics[]): CategorySummary {
  let totalLines = 0;
  let codeLines = 0;
  let cyclomaticComplexity = 0;
  let functionCount = 0;
  for (const file of files) {
    totalLines += file.totalLines;
    codeLines += file.codeLines;
    cyclomaticComplexity += file.cyclomaticComplexity;
    functionCount += file.functionCount;
  }
  return {
    files: files.length,
    totalLines,
    codeLines,
    cyclomaticComplexity,
    functionCount,
  };
}

function listFilesInGitRef(ref: string): readonly string[] {
  const raw = git(['ls-tree', '-r', '--name-only', ref]);
  return raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .sort();
}

function listFilesInWorktree(): readonly string[] {
  const result: string[] = [];
  const walk = (dir: string): void => {
    if (!existsSync(dir)) {
      return;
    }
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (
        entry.name === '.git' ||
        entry.name === 'node_modules' ||
        entry.name === 'dist' ||
        entry.name === 'out'
      ) {
        continue;
      }
      const full = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        result.push(relative(REPO_ROOT, full).split(sep).join('/'));
      }
    }
  };
  walk(join(REPO_ROOT, 'src'));
  walk(join(REPO_ROOT, 'plugins'));
  walk(join(REPO_ROOT, 'vscode-svg-extension', 'src'));
  walk(join(REPO_ROOT, 'dsh-plugin', 'src'));
  return result.sort();
}

function analyzeRef(ref: string, useWorktree: boolean): SnapshotSummary {
  const allPaths = useWorktree ? listFilesInWorktree() : listFilesInGitRef(ref);
  const cliFiles: FileMetrics[] = [];
  const vscodeFiles: FileMetrics[] = [];
  const dshFiles: FileMetrics[] = [];

  for (const filePath of allPaths) {
    if (!filePath.endsWith('.ts')) {
      continue;
    }
    const cliCategory = classifyCliPath(filePath);
    const isVscode = filePath.startsWith('vscode-svg-extension/src/');
    const isDsh = filePath.startsWith('dsh-plugin/src/');
    if (cliCategory === null && !isVscode && !isDsh) {
      continue;
    }
    const text = useWorktree
      ? readFileSync(join(REPO_ROOT, filePath), 'utf8')
      : git(['show', `${ref}:${filePath}`]);
    const { totalLines, codeLines } = countCodeLines(text);
    const { cyclomaticComplexity, functionCount } = computeCyclomaticComplexity(filePath, text);
    const entry: FileMetrics = {
      path: filePath,
      category: cliCategory ?? (isVscode ? 'vscode' : 'dsh'),
      responsibility: extractResponsibility(text, filePath),
      totalLines,
      codeLines,
      cyclomaticComplexity,
      functionCount,
    };
    if (cliCategory !== null) {
      cliFiles.push(entry);
    } else if (isVscode) {
      vscodeFiles.push(entry);
    } else {
      dshFiles.push(entry);
    }
  }

  const cliByCategory: Record<CliCategory, CategorySummary> = {
    kernel: summarize(cliFiles.filter((f) => f.category === 'kernel')),
    assembly: summarize(cliFiles.filter((f) => f.category === 'assembly')),
    plugins: summarize(cliFiles.filter((f) => f.category === 'plugins')),
  };

  return {
    ref: useWorktree ? 'WORKTREE' : ref,
    cliFiles,
    vscodeFiles,
    dshFiles,
    cliByCategory,
    cliTotal: summarize(cliFiles),
  };
}

function formatDelta(current: number, baseline: number): string {
  const diff = current - baseline;
  return diff >= 0 ? `+${diff}` : String(diff);
}

function renderMarkdown(baseline: SnapshotSummary, target: SnapshotSummary): string {
  const lines: string[] = [
    '# CLI 插件式重构代码指标报告（自动生成）',
    '',
    '> 本报告由 `scripts/generate-metrics.ts` 从 Git 历史与 TypeScript AST 自动生成，禁止手工修改。',
    '> 对比基线：`final`（Phase 1） vs `' + target.ref + '`（Phase 2）。',
    '> 统计范围：仅 CLI 生产代码（排除 `node_modules/`、`dist/`、`out/`、`test/`）；VSCode 扩展与 DSH 插件单独列出，不混入 CLI 重构增量。',
    '',
    '## 1. CLI 代码行数与圈复杂度对比（按「内核 / 装配处 / 插件」拆分）',
    '',
    '| 类别 | 文件数（`final` → 当前） | 总行数（`final` → 当前 / 增量） | 有效代码行（`final` → 当前 / 增量） | 圈复杂度总和（`final` → 当前 / 增量） | 函数/方法数 |',
    '|---|---|---|---|---|---|',
  ];

  const labels: readonly [CliCategory, string][] = [
    ['kernel', '内核（Kernel）'],
    ['assembly', '装配处（Assembly/Host）'],
    ['plugins', '插件（Plugins）'],
  ];

  for (const [key, label] of labels) {
    const b = baseline.cliByCategory[key];
    const t = target.cliByCategory[key];
    lines.push(
      `| ${label} | ${b.files} → ${t.files} | ${b.totalLines} → ${t.totalLines} (${formatDelta(t.totalLines, b.totalLines)}) | ${b.codeLines} → ${t.codeLines} (${formatDelta(t.codeLines, b.codeLines)}) | ${b.cyclomaticComplexity} → ${t.cyclomaticComplexity} (${formatDelta(t.cyclomaticComplexity, b.cyclomaticComplexity)}) | ${b.functionCount} → ${t.functionCount} |`,
    );
  }

  const bt = baseline.cliTotal;
  const tt = target.cliTotal;
  lines.push(
    `| **CLI 合计** | **${bt.files} → ${tt.files}** | **${bt.totalLines} → ${tt.totalLines} (${formatDelta(tt.totalLines, bt.totalLines)})** | **${bt.codeLines} → ${tt.codeLines} (${formatDelta(tt.codeLines, bt.codeLines)})** | **${bt.cyclomaticComplexity} → ${tt.cyclomaticComplexity} (${formatDelta(tt.cyclomaticComplexity, bt.cyclomaticComplexity)})** | **${bt.functionCount} → ${tt.functionCount}** |`,
  );

  lines.push('', '## 2. CLI 文件清单与职责（当前版本）', '');
  lines.push('| 类别 | 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |');
  lines.push('|---|---|---:|---:|---:|---|');
  const categoryName: Record<CliCategory, string> = {
    kernel: '内核',
    assembly: '装配处',
    plugins: '插件',
  };
  for (const file of target.cliFiles) {
    const cat = categoryName[file.category as CliCategory];
    const safeDesc = file.responsibility.replaceAll('|', '\\|');
    lines.push(
      `| ${cat} | \`${file.path}\` | ${file.totalLines} | ${file.codeLines} | ${file.cyclomaticComplexity} | ${safeDesc} |`,
    );
  }

  lines.push('', '## 3. VSCode 扩展代码统计（独立列出，不计入 CLI 增量）', '');
  if (target.vscodeFiles.length === 0) {
    lines.push('_（暂无文件）_');
  } else {
    const vsSum = summarize(target.vscodeFiles);
    lines.push(
      `合计：${vsSum.files} 个文件，总行数 ${vsSum.totalLines}，有效代码行 ${vsSum.codeLines}，圈复杂度 ${vsSum.cyclomaticComplexity}。`,
    );
    lines.push('', '| 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |');
    lines.push('|---|---:|---:|---:|---|');
    for (const file of target.vscodeFiles) {
      lines.push(
        `| \`${file.path}\` | ${file.totalLines} | ${file.codeLines} | ${file.cyclomaticComplexity} | ${file.responsibility.replaceAll('|', '\\|')} |`,
      );
    }
  }

  if (target.dshFiles.length > 0) {
    lines.push('', '## 4. DeepSeek Harness (dsh) 插件代码统计（独立列出，不计入 CLI 增量）', '');
    const dshSum = summarize(target.dshFiles);
    lines.push(
      `合计：${dshSum.files} 个文件，总行数 ${dshSum.totalLines}，有效代码行 ${dshSum.codeLines}，圈复杂度 ${dshSum.cyclomaticComplexity}。`,
    );
    lines.push('', '| 文件路径 | 总行数 | 有效代码行 | 圈复杂度 | 职责 |');
    lines.push('|---|---:|---:|---:|---|');
    for (const file of target.dshFiles) {
      lines.push(
        `| \`${file.path}\` | ${file.totalLines} | ${file.codeLines} | ${file.cyclomaticComplexity} | ${file.responsibility.replaceAll('|', '\\|')} |`,
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

const targetArg = process.argv[2];
const baseline = analyzeRef('final', false);
const target =
  targetArg !== undefined && targetArg !== '--worktree'
    ? analyzeRef(targetArg, false)
    : analyzeRef('HEAD', true);

mkdirSync(METRICS_DIR, { recursive: true });
writeFileSync(join(METRICS_DIR, 'metrics-report.md'), renderMarkdown(baseline, target), 'utf8');
writeFileSync(
  join(METRICS_DIR, 'metrics.json'),
  `${JSON.stringify({ baseline, target }, null, 2)}\n`,
  'utf8',
);
process.stdout.write(
  `Generated docs/metrics/metrics-report.md and docs/metrics/metrics.json (final -> ${target.ref})\n`,
);
