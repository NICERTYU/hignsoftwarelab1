import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { EditorApi } from '../editor/EditorApi.ts';
import { HelpFormatter } from './HelpFormatter.ts';
import { ShowFormatter } from './ShowFormatter.ts';
import { TreeFormatter } from './TreeFormatter.ts';

/** A command implementation: receives the arguments after the command name. */
type CommandHandler = (args: readonly string[]) => string;

/** Upper bound used for commands with a variadic argument list. */
const UNBOUNDED = Number.POSITIVE_INFINITY;

/**
 * Name -> handler dispatch, the **single allowed command-name dispatch point**
 * of the CLI layer (design contract §3/§4.6; the other one is `ShapeFactory`).
 *
 * The dispatcher is intentionally thin: it validates argument counts, parses
 * numbers through `NumberFormat`, asks the editor for the current document
 * where required, and returns the exact text the REPL should print. Expected
 * failures are thrown as `CommandError` so the REPL renders them as
 * `error: <message>` on stdout.
 *
 * A document is required by every command except `init`, `read` and `help`;
 * for those the `no document. use 'init' or 'read' first` error is raised
 * before argument validation, as the contract specifies.
 */
export class CommandDispatcher {
  readonly #editor: EditorApi;
  readonly #handlers: ReadonlyMap<string, CommandHandler>;
  readonly #treeFormatter = new TreeFormatter();
  readonly #showFormatter = new ShowFormatter();
  readonly #helpFormatter = new HelpFormatter();

  constructor(editor: EditorApi) {
    this.#editor = editor;
    this.#handlers = new Map<string, CommandHandler>([
      ['init', (args) => this.#init(args)],
      ['read', (args) => this.#read(args)],
      ['save', (args) => this.#save(args)],
      ['canvas', (args) => this.#canvas(args)],
      ['create', (args) => this.#create(args)],
      ['delete', (args) => this.#delete(args)],
      ['move', (args) => this.#move(args)],
      ['scale', (args) => this.#scale(args)],
      ['set', (args) => this.#set(args)],
      ['group', (args) => this.#group(args)],
      ['ungroup', (args) => this.#ungroup(args)],
      ['addto', (args) => this.#addto(args)],
      ['front', (args) => this.#front(args)],
      ['back', (args) => this.#back(args)],
      ['tree', (args) => this.#tree(args)],
      ['show', (args) => this.#show(args)],
      ['help', (args) => this.#help(args)],
      ['undo', (args) => this.#undo(args)],
      ['redo', (args) => this.#redo(args)],
    ]);
  }

  /** Executes one already-tokenised command and returns the text to print. */
  dispatch(tokens: readonly string[]): string {
    if (tokens.length === 0) {
      return '';
    }
    const name = tokens[0] as string;
    const handler = this.#handlers.get(name);
    if (handler === undefined) {
      throw new CommandError(`unknown command: ${name}`);
    }
    return handler(tokens.slice(1));
  }

  // --- document commands (no document required) ---------------------------

  #init(args: readonly string[]): string {
    CommandDispatcher.#assertArgumentCount(args, 0, 2, 'init [w] [h]');
    const width = args.length >= 1 ? NumberFormat.parse(args[0] as string) : undefined;
    const height = args.length >= 2 ? NumberFormat.parse(args[1] as string) : undefined;
    return this.#editor.init(width, height);
  }

  #read(args: readonly string[]): string {
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'read <file.svg>');
    return this.#editor.read(args[0] as string);
  }

  #save(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 0, 1, 'save [file.svg]');
    return args.length === 0 ? this.#editor.save() : this.#editor.save(args[0]);
  }

  #canvas(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 0, 2, 'canvas [w] [h]');
    if (args.length === 0) {
      return this.#editor.canvas();
    }
    const width = NumberFormat.parse(args[0] as string);
    const height = args.length === 2 ? NumberFormat.parse(args[1] as string) : undefined;
    return this.#editor.canvas(width, height);
  }

  // --- edit commands (document required) ----------------------------------

  #create(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(
      args,
      2,
      UNBOUNDED,
      'create <type> <id> [params…] [in <containerId>]',
    );
    return this.#editor.createShape(
      args[0] as string,
      args[1] as string,
      args.slice(2),
    );
  }

  #delete(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'delete <id>');
    return this.#editor.deleteShape(args[0] as string);
  }

  #move(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 3, 3, 'move <id> <dx> <dy>');
    const dx = NumberFormat.parse(args[1] as string);
    const dy = NumberFormat.parse(args[2] as string);
    return this.#editor.moveShape(args[0] as string, dx, dy);
  }

  #scale(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 2, 2, 'scale <id> <factor>');
    const factor = NumberFormat.parse(args[1] as string);
    return this.#editor.scaleShape(args[0] as string, factor);
  }

  #set(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 3, 3, 'set <id> <attr> <value>');
    return this.#editor.setAttribute(
      args[0] as string,
      args[1] as string,
      args[2] as string,
    );
  }

  #group(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(
      args,
      2,
      UNBOUNDED,
      'group <newId> <id1> <id2>…',
    );
    return this.#editor.groupShapes(args[0] as string, args.slice(1));
  }

  #ungroup(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'ungroup <gid>');
    return this.#editor.ungroupShape(args[0] as string);
  }

  #addto(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 2, 2, 'addto <gid> <id>');
    return this.#editor.addToGroup(args[0] as string, args[1] as string);
  }

  #front(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'front <id>');
    return this.#editor.bringToFront(args[0] as string);
  }

  #back(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'back <id>');
    return this.#editor.sendToBack(args[0] as string);
  }

  // --- display commands (document required, never undoable) ----------------

  #tree(args: readonly string[]): string {
    const document = this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 0, 1, 'tree [id]');
    return this.#treeFormatter.format(document, args[0]);
  }

  #show(args: readonly string[]): string {
    const document = this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 1, 1, 'show <id>');
    return this.#showFormatter.format(document.require(args[0] as string));
  }

  #help(args: readonly string[]): string {
    CommandDispatcher.#assertArgumentCount(args, 0, 0, 'help');
    return this.#helpFormatter.format();
  }

  // --- history ------------------------------------------------------------

  #undo(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 0, 0, 'undo');
    return this.#editor.undo();
  }

  #redo(args: readonly string[]): string {
    this.#requireDocument();
    CommandDispatcher.#assertArgumentCount(args, 0, 0, 'redo');
    return this.#editor.redo();
  }

  // --- helpers ------------------------------------------------------------

  #requireDocument(): Document {
    return this.#editor.requireDocument();
  }

  static #assertArgumentCount(
    args: readonly string[],
    minimum: number,
    maximum: number,
    syntax: string,
  ): void {
    if (args.length < minimum || args.length > maximum) {
      throw new CommandError(`usage: ${syntax}`);
    }
  }
}
