import { readdirSync } from 'node:fs';
import { DirectoryReadError } from './DirectoryReadError.ts';
import type { DirectoryEntry, DirectoryEntryKind, DirectoryReader } from './DirectoryReader.ts';

/**
 * Adapter pattern **Adapter**: adapts Node.js `node:fs` (`readdirSync` / `Dirent`)
 * and `process.cwd()` (Adaptee) to the plugin's `DirectoryReader` Target interface.
 */
export class NodeFsDirectoryAdapter implements DirectoryReader {
  readonly #cwdProvider: () => string;

  constructor(cwdProvider: () => string = () => process.cwd()) {
    this.#cwdProvider = cwdProvider;
  }

  getWorkingDirectory(): string {
    return this.#cwdProvider();
  }

  listEntries(dirPath: string): readonly DirectoryEntry[] {
    try {
      const dirents = readdirSync(dirPath, { withFileTypes: true });
      const entries: DirectoryEntry[] = [];
      for (const dirent of dirents) {
        entries.push({
          name: dirent.name,
          kind: NodeFsDirectoryAdapter.#classify(dirent),
        });
      }
      return entries;
    } catch {
      throw new DirectoryReadError(dirPath);
    }
  }

  static #classify(dirent: {
    isDirectory(): boolean;
    isFile(): boolean;
    isSymbolicLink(): boolean;
  }): DirectoryEntryKind {
    if (dirent.isDirectory()) {
      return 'dir';
    }
    if (dirent.isFile()) {
      return 'file';
    }
    if (dirent.isSymbolicLink()) {
      return 'symlink';
    }
    return 'other';
  }
}
