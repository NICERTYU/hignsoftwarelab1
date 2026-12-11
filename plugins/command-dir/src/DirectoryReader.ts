/** Classification of one direct child entry inside a directory. */
export type DirectoryEntryKind = 'dir' | 'file' | 'symlink' | 'other';

/** Domain-level value describing one direct child returned by `DirectoryReader`. */
export interface DirectoryEntry {
  readonly name: string;
  readonly kind: DirectoryEntryKind;
}

/**
 * Adapter pattern **Target** interface: decouples `DirCommand` (Client) from
 * Node.js `node:fs` / `process.cwd()` (Adaptee) so directory listing logic can
 * be unit-tested with deterministic in-memory test doubles.
 */
export interface DirectoryReader {
  getWorkingDirectory(): string;
  listEntries(dirPath: string): readonly DirectoryEntry[];
}
