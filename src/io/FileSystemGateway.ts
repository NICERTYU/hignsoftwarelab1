import { readFileSync, writeFileSync } from 'node:fs';
import { FileAccessError } from './FileAccessError.ts';
import type { FileGateway } from './FileGateway.ts';

/**
 * `FileGateway` adapter over `node:fs`.
 *
 * The rest of the application never touches the file system: every failure is
 * normalised to `FileAccessError(operation, path)`, which the editor renders as
 * `cannot read file: <path>` / `cannot write file: <path>`.
 */
export class FileSystemGateway implements FileGateway {
  readText(path: string): string {
    try {
      return readFileSync(path, 'utf8');
    } catch {
      throw new FileAccessError('read', path);
    }
  }

  writeText(path: string, contents: string): void {
    try {
      writeFileSync(path, contents, 'utf8');
    } catch {
      throw new FileAccessError('write', path);
    }
  }
}
