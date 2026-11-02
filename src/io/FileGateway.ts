/**
 * Port abstracting the file system, so the editor can be tested in memory.
 * Implemented by `FileSystemGateway`.
 */
export interface FileGateway {
  readText(path: string): string;
  writeText(path: string, contents: string): void;
}
