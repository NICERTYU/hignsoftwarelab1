import { AddToCommand } from '../commands/AddToCommand.ts';
import { BringToFrontCommand } from '../commands/BringToFrontCommand.ts';
import { CommandHistory } from '../commands/CommandHistory.ts';
import { CreateCommand } from '../commands/CreateCommand.ts';
import { DeleteCommand } from '../commands/DeleteCommand.ts';
import type { DocumentHost } from '../commands/DocumentHost.ts';
import type { EditCommand } from '../commands/EditCommand.ts';
import { GroupCommand } from '../commands/GroupCommand.ts';
import { MoveCommand } from '../commands/MoveCommand.ts';
import { ScaleCommand } from '../commands/ScaleCommand.ts';
import { SendToBackCommand } from '../commands/SendToBackCommand.ts';
import { SetAttributeCommand } from '../commands/SetAttributeCommand.ts';
import { UngroupCommand } from '../commands/UngroupCommand.ts';
import { CommandError } from '../domain/CommandError.ts';
import { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { EditorApi } from './EditorApi.ts';
import type { EditorDependencies } from './EditorDependencies.ts';
import { FileAccessError } from '../io/FileAccessError.ts';

/**
 * Application facade: the only object the CLI talks to.
 *
 * Responsibilities:
 * - own the current document and its source path;
 * - build exactly one edit command per editing call and run it through the
 *   undo/redo history;
 * - keep the injected io ports as the only way to touch files/parsing;
 * - translate file failures into the specified `error:` messages;
 * - lock undo/redo after document (io) commands;
 * - keep failed commands side-effect free (commands restore their snapshot).
 *
 * History boundaries: `init`/`read` start a new document, so they clear the
 * history; `save` only locks it. A canvas RESIZE clears it too (and therefore
 * locks): undo is implemented with whole-document snapshots, so keeping
 * pre-resize edit commands would let a later undo silently restore the old
 * canvas size — the resize must remain an uncrossable io boundary, exactly
 * like a document load. After the next edit command, undo crosses only edits
 * made after the resize.
 */
export class Editor implements EditorApi, DocumentHost {
  readonly #deps: EditorDependencies;
  readonly #history = new CommandHistory();
  #document: Document | null = null;

  constructor(deps: EditorDependencies) {
    this.#deps = deps;
  }

  // --- DocumentHost -------------------------------------------------------

  getDocument(): Document | null {
    return this.#document;
  }

  setDocument(document: Document | null): void {
    this.#document = document;
  }

  /** The current document, or `no document. use 'init' or 'read' first`. */
  requireDocument(): Document {
    const document = this.#document;
    if (document === null) {
      throw new CommandError("no document. use 'init' or 'read' first");
    }
    return document;
  }

  // --- Document (io) commands: undo/redo is forbidden afterwards ----------

  init(width?: number, height?: number): string {
    const document = new Document(width, height);
    this.#document = document;
    this.#history.clear();
    return `canvas ${Editor.#formatSize(document.width)}x${Editor.#formatSize(document.height)} created`;
  }

  read(file: string): string {
    const xml = this.#readText(file);
    const parsed = this.#deps.svgParser.parse(xml, file);
    parsed.document.setSourcePath(file);
    this.#document = parsed.document;
    this.#history.clear();
    const lines = parsed.warnings.map((warning) => `warning: ${warning}`);
    lines.push(`read ${file} (${parsed.document.countElements()} elements)`);
    return lines.join('\n');
  }

  save(file?: string): string {
    const document = this.requireDocument();
    const path = file ?? document.sourcePath;
    if (path === null) {
      throw new CommandError("no file path: use 'save <file.svg>'");
    }
    const xml = this.#deps.svgWriter.serialize(document);
    this.#writeText(path, xml);
    this.#history.lock();
    return `saved to ${path} (${document.countElements()} elements)`;
  }

  canvas(width?: number, height?: number): string {
    const document = this.requireDocument();
    if (width === undefined && height === undefined) {
      return `canvas ${Editor.#formatSize(document.width)}x${Editor.#formatSize(document.height)}`;
    }
    const oldWidth = document.width;
    const oldHeight = document.height;
    try {
      document.resize(width ?? oldWidth, height ?? oldHeight);
    } catch (error) {
      document.resize(oldWidth, oldHeight);
      throw error;
    }
    // A resize is an io history boundary like init/read: undo snapshots are
    // whole documents, so keeping pre-resize commands would let an undo
    // silently restore the old canvas size. Clearing the history guarantees
    // undo can only ever cross edits made after the resize.
    this.#history.clear();
    return `canvas resized to ${Editor.#formatSize(document.width)}x${Editor.#formatSize(document.height)}`;
  }

  // --- Edit commands: one call == one undo unit ---------------------------

  createShape(type: string, id: string, args: readonly string[]): string {
    this.requireDocument();
    const parsed = this.#deps.shapeFactory.create(type, id, args);
    return this.#run(new CreateCommand(parsed.shape, parsed.inContainerId));
  }

  deleteShape(id: string): string {
    return this.#run(new DeleteCommand(id));
  }

  moveShape(id: string, dx: number, dy: number): string {
    return this.#run(new MoveCommand(id, dx, dy));
  }

  scaleShape(id: string, factor: number): string {
    return this.#run(new ScaleCommand(id, factor));
  }

  setAttribute(id: string, name: string, value: string): string {
    return this.#run(new SetAttributeCommand(id, name, value));
  }

  groupShapes(newId: string, ids: readonly string[]): string {
    return this.#run(new GroupCommand(newId, ids));
  }

  ungroupShape(id: string): string {
    return this.#run(new UngroupCommand(id));
  }

  addToGroup(containerId: string, id: string): string {
    return this.#run(new AddToCommand(containerId, id));
  }

  bringToFront(id: string): string {
    return this.#run(new BringToFrontCommand(id));
  }

  sendToBack(id: string): string {
    return this.#run(new SendToBackCommand(id));
  }

  undo(): string {
    this.requireDocument();
    return this.#history.undo(this);
  }

  redo(): string {
    this.requireDocument();
    return this.#history.redo(this);
  }

  #run(command: EditCommand): string {
    this.requireDocument();
    return this.#history.execute(command, this);
  }

  #readText(file: string): string {
    try {
      return this.#deps.fileGateway.readText(file);
    } catch (error) {
      if (error instanceof FileAccessError) {
        throw new CommandError(`cannot ${error.operation} file: ${error.path}`);
      }
      throw error;
    }
  }

  #writeText(file: string, contents: string): void {
    try {
      this.#deps.fileGateway.writeText(file, contents);
    } catch (error) {
      if (error instanceof FileAccessError) {
        throw new CommandError(`cannot ${error.operation} file: ${error.path}`);
      }
      throw error;
    }
  }

  static #formatSize(value: number): string {
    return NumberFormat.format(value);
  }
}
