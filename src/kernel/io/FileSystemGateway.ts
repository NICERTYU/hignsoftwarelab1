import { readFileSync, writeFileSync } from 'node:fs';
import { FileAccessError } from './FileAccessError.ts';
import type { FileGateway } from './FileGateway.ts';

/** `FileGateway` adapter over `node:fs`. */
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
