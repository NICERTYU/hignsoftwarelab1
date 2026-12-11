/**
 * Raised by a `FileGateway` when a file cannot be read or written.
 * The editor converts it to the user-facing `cannot read/write file: <path>`.
 */
export class FileAccessError extends Error {
  readonly operation: 'read' | 'write';
  readonly path: string;

  constructor(operation: 'read' | 'write', path: string) {
    super(`${operation} failed: ${path}`);
    this.name = 'FileAccessError';
    this.operation = operation;
    this.path = path;
  }
}
