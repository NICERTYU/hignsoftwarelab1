import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One TypeScript source file across `src/` or `plugins/<pkg>/src/`, with repo-relative POSIX path. */
export interface SourceFile {
  /** Absolute path on disk. */
  readonly path: string;
  /** Repo-relative path, e.g. `src/kernel/domain/Shape.ts` or `plugins/builtin-shapes/src/Rect.ts`. */
  readonly relativePath: string;
  readonly text: string;
}

const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const SRC_ROOT = join(REPO_ROOT, 'src');
const PLUGINS_ROOT = join(REPO_ROOT, 'plugins');

function walkTs(directory: string, out: SourceFile[]): void {
  if (!existsSync(directory)) {
    return;
  }
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist') {
        continue;
      }
      walkTs(fullPath, out);
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      out.push({
        path: fullPath,
        relativePath: relative(REPO_ROOT, fullPath).split(sep).join('/'),
        text: readFileSync(fullPath, 'utf8'),
      });
    }
  }
}

/** Reads every CLI TypeScript source file under `src/` and `plugins/<pkg>/src/`. */
export function readSourceFiles(): SourceFile[] {
  const files: SourceFile[] = [];
  walkTs(SRC_ROOT, files);
  if (existsSync(PLUGINS_ROOT)) {
    for (const pkg of readdirSync(PLUGINS_ROOT, { withFileTypes: true })) {
      if (pkg.isDirectory()) {
        walkTs(join(PLUGINS_ROOT, pkg.name, 'src'), files);
      }
    }
  }
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  return files;
}
