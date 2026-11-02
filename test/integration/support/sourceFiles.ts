import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

/** One TypeScript source file of `src/`, with repo-relative POSIX path. */
export interface SourceFile {
  /** Absolute path on disk. */
  readonly path: string;
  /** Path relative to `src/`, e.g. `cli/CommandLexer.ts` (POSIX separators). */
  readonly relativePath: string;
  readonly text: string;
}

const SRC_ROOT = fileURLToPath(new URL('../../../src/', import.meta.url));

/** Reads every TypeScript file under `src/`, sorted by relative path (deterministic). */
export function readSourceFiles(): SourceFile[] {
  const files: SourceFile[] = [];
  const walk = (directory: string): void => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      const fullPath = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith('.ts')) {
        files.push({
          path: fullPath,
          relativePath: relative(SRC_ROOT, fullPath).split(sep).join('/'),
          text: readFileSync(fullPath, 'utf8'),
        });
      }
    }
  };
  walk(SRC_ROOT);
  files.sort((left, right) => left.relativePath.localeCompare(right.relativePath));
  return files;
}
