/** Raised by a `DirectoryReader` implementation when listing a directory fails. */
export class DirectoryReadError extends Error {
  readonly path: string;

  constructor(path: string) {
    super(`cannot read directory: ${path}`);
    this.name = 'DirectoryReadError';
    this.path = path;
  }
}
