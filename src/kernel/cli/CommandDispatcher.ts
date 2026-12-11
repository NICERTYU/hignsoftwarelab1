import { CommandError } from '../domain/CommandError.ts';
import type { EditorApi } from '../editor/EditorApi.ts';
import type { CommandContext } from '../extensions/Command.ts';
import type { CommandRegistry } from '../registry/CommandRegistry.ts';
import { TreeDecoratorRegistry } from '../registry/TreeDecoratorRegistry.ts';
import { HelpFormatter } from './HelpFormatter.ts';
import { ShowFormatter } from './ShowFormatter.ts';
import { TreeFormatter } from './TreeFormatter.ts';

/**
 * Registry-driven command dispatcher (Extension Point 2).
 *
 * Holds zero hardcoded command names or handlers: every command (built-in or
 * optional plugin) is looked up in `CommandRegistry` and executed through the
 * uniform `Command` interface.
 */
export class CommandDispatcher {
  readonly #editor: EditorApi;
  readonly #commands: CommandRegistry;
  readonly #treeFormatter: TreeFormatter;
  readonly #showFormatter = new ShowFormatter();
  readonly #helpFormatter: HelpFormatter;

  constructor(
    editor: EditorApi,
    commands: CommandRegistry,
    decorators: TreeDecoratorRegistry = new TreeDecoratorRegistry(),
  ) {
    this.#editor = editor;
    this.#commands = commands;
    this.#treeFormatter = new TreeFormatter(decorators);
    this.#helpFormatter = new HelpFormatter(commands);
  }

  /** Executes one tokenised command line and returns the text to print. */
  dispatch(tokens: readonly string[]): string {
    if (tokens.length === 0) {
      return '';
    }
    const name = tokens[0] as string;
    const command = this.#commands.get(name);
    if (command === undefined) {
      throw new CommandError(`unknown command: ${name}`);
    }
    if (command.requiresDocument === true) {
      this.#editor.requireDocument();
    }
    return command.execute(tokens.slice(1), this.#createContext());
  }

  #createContext(): CommandContext {
    return {
      editor: this.#editor,
      getDocument: () => this.#editor.getDocument(),
      requireDocument: () => this.#editor.requireDocument(),
      formatTree: (rootId?: string) =>
        this.#treeFormatter.format(this.#editor.requireDocument(), rootId),
      formatShow: (shapeId: string) =>
        this.#showFormatter.format(this.#editor.requireDocument().require(shapeId)),
      formatHelp: () => this.#helpFormatter.format(),
    };
  }
}
