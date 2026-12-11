/**
 * Expected user/domain failure surfaced as `error: <message>` by the CLI.
 * Any non-CommandError represents an unexpected bug.
 */
export class CommandError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandError';
  }
}
