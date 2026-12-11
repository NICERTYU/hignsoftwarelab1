import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import { Document } from '../../../src/kernel/domain/Document.ts';
import { NumberFormat } from '../../../src/kernel/domain/NumberFormat.ts';
import type { EditorApi } from '../../../src/kernel/editor/EditorApi.ts';

/**
 * An in-memory `EditorApi` stand-in for CLI tests.
 *
 * Every method returns the call it received (e.g. `moveShape(c1, 130, 100)`),
 * so a dispatcher test can assert both routing and argument conversion without
 * touching the real editor. Commands that need a document go through
 * `requireDocument()` exactly like the real editor, including the contract
 * error message. A `Document` may be passed in to exercise display commands.
 */
export class FakeEditor implements EditorApi {
  #document: Document | null;

  constructor(document: Document | null = null) {
    this.#document = document;
  }

  setDocument(document: Document | null): void {
    this.#document = document;
  }

  getDocument(): Document | null {
    return this.#document;
  }

  requireDocument(): Document {
    if (this.#document === null) {
      throw new CommandError("no document. use 'init' or 'read' first");
    }
    return this.#document;
  }

  init(width?: number, height?: number): string {
    this.#document = new Document(width ?? 800, height ?? 600);
    return `init(width=${FakeEditor.show(width)}, height=${FakeEditor.show(height)})`;
  }

  read(file: string): string {
    this.#document = new Document(400, 300);
    return `read(${file})`;
  }

  save(file?: string): string {
    return `save(file=${file ?? 'undefined'})`;
  }

  canvas(width?: number, height?: number): string {
    return `canvas(width=${FakeEditor.show(width)}, height=${FakeEditor.show(height)})`;
  }

  createShape(type: string, id: string, args: readonly string[]): string {
    return `createShape(${type}, ${id}, [${args.join(',')}])`;
  }

  deleteShape(id: string): string {
    return `deleteShape(${id})`;
  }

  moveShape(id: string, dx: number, dy: number): string {
    return `moveShape(${id}, ${NumberFormat.format(dx)}, ${NumberFormat.format(dy)})`;
  }

  scaleShape(id: string, factor: number): string {
    return `scaleShape(${id}, ${NumberFormat.format(factor)})`;
  }

  setAttribute(id: string, name: string, value: string): string {
    return `setAttribute(${id}, ${name}, ${value})`;
  }

  groupShapes(newId: string, ids: readonly string[]): string {
    return `groupShapes(${newId}, [${ids.join(',')}])`;
  }

  ungroupShape(id: string): string {
    return `ungroupShape(${id})`;
  }

  addToGroup(containerId: string, id: string): string {
    return `addToGroup(${containerId}, ${id})`;
  }

  bringToFront(id: string): string {
    return `bringToFront(${id})`;
  }

  sendToBack(id: string): string {
    return `sendToBack(${id})`;
  }

  undo(): string {
    return 'undo()';
  }

  redo(): string {
    return 'redo()';
  }

  private static show(value: number | undefined): string {
    return value === undefined ? 'undefined' : NumberFormat.format(value);
  }
}
