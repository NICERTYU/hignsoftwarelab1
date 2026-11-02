/**
 * A single user-facing command failure.
 *
 * Commands/editor/domain throw this error for any expected failure (bad id,
 * bad number, missing file, ...). The CLI prints `error: <message>` and the
 * failed command must not leave the document mutated.
 */
export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandError';
  }
}
