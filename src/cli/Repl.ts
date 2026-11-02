import { createInterface } from 'node:readline';
import { CommandError } from '../domain/CommandError.ts';
import type { EditorApi } from '../editor/EditorApi.ts';
import { CommandDispatcher } from './CommandDispatcher.ts';
import { CommandLexer } from './CommandLexer.ts';

/** Streams and terminal behaviour injectable for tests (no child processes needed). */
export interface ReplOptions {
  /** Input stream; defaults to `process.stdin`. */
  readonly input?: NodeJS.ReadableStream;
  /** Output stream (banner, prompt, results and errors); defaults to `process.stdout`. */
  readonly output?: NodeJS.WritableStream;
  /** Whether to let readline do TTY line editing; defaults to true for process streams. */
  readonly terminal?: boolean;
  /** Whether to print a final newline on EOF; defaults to true. */
  readonly finalNewline?: boolean;
}

/**
 * The interactive `svg>` REPL.
 *
 * Output contract (design contract §5.4):
 * - banner `svg-editor 0.1 — type 'help' for commands`, then one blank line;
 * - prompt `svg> ` before every line;
 * - blank lines and whole-line comments print nothing;
 * - command results go to stdout, one trailing newline each;
 * - `CommandError` is rendered as `error: <message>` on stdout so the
 *   transcript keeps its interactive order;
 * - EOF closes the REPL (exit code 0, `run()` resolves).
 *
 * Streams are injected for tests, so the CLI layer can be exercised without
 * spawning a child process.
 */
export class Repl {
  static readonly BANNER = "svg-editor 0.1 — type 'help' for commands";

  readonly #dispatcher: CommandDispatcher;
  readonly #lexer = new CommandLexer();
  readonly #options: ReplOptions;

  constructor(editor: EditorApi, options: ReplOptions = {}) {
    this.#dispatcher = new CommandDispatcher(editor);
    this.#options = options;
  }

  async run(): Promise<void> {
    const input = this.#options.input ?? process.stdin;
    const output = this.#options.output ?? process.stdout;
    const injected = this.#options.input !== undefined || this.#options.output !== undefined;
    const terminal = this.#options.terminal ?? (injected ? false : undefined);
    const finalNewline = this.#options.finalNewline ?? true;

    output.write(`${Repl.BANNER}\n\n`);

    await new Promise<void>((resolve, reject) => {
      const readline = createInterface({ input, output, terminal });
      readline.setPrompt('svg> ');
      readline.prompt();

      readline.on('line', (line: string) => {
        let text: string;
        try {
          text = this.#dispatcher.dispatch(this.#lexer.tokenize(line));
        } catch (error) {
          if (error instanceof CommandError) {
            output.write(`error: ${error.message}\n`);
            readline.prompt();
            return;
          }
          readline.close();
          reject(error instanceof Error ? error : new Error(String(error)));
          return;
        }
        if (text.length > 0) {
          output.write(`${text}\n`);
        }
        readline.prompt();
      });

      readline.on('close', () => {
        if (finalNewline) {
          output.write('\n');
        }
        resolve();
      });
    });
  }
}
