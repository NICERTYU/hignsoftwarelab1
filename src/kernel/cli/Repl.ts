import { createInterface } from 'node:readline';
import { CommandError } from '../domain/CommandError.ts';
import type { CommandDispatcher } from './CommandDispatcher.ts';
import { CommandLexer } from './CommandLexer.ts';

/** Streams and terminal behaviour injectable for tests (no child processes needed). */
export interface ReplOptions {
  readonly input?: NodeJS.ReadableStream;
  readonly output?: NodeJS.WritableStream;
  readonly terminal?: boolean;
  readonly finalNewline?: boolean;
}

/** Interactive `svg>` REPL driving a `CommandDispatcher`. */
export class Repl {
  static readonly BANNER = "svg-editor 0.1 — type 'help' for commands";

  readonly #dispatcher: CommandDispatcher;
  readonly #lexer = new CommandLexer();
  readonly #options: ReplOptions;

  constructor(dispatcher: CommandDispatcher, options: ReplOptions = {}) {
    this.#dispatcher = dispatcher;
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
