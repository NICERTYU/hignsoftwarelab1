import type { Document } from '../domain/Document.ts';
import type { DocumentHost } from '../commands/DocumentHost.ts';
import type { EditorApi } from './EditorApi.ts';
import type { EditorDependencies } from './EditorDependencies.ts';

/**
 * Application facade: the only object the CLI talks to.
 *
 * Responsibilities (implemented in the editor phase):
 * - own the current document and its source path;
 * - build one edit command per editing call and run it through the history;
 * - translate io failures into the specified `error:` messages;
 * - lock undo/redo after document (io) commands;
 * - keep failed commands side-effect free (command snapshots are restored).
 *
 * NOTE: this skeleton is replaced by the full implementation in the editor
 * phase; the public surface is frozen by the design contract.
 */
export class Editor implements EditorApi, DocumentHost {
  protected readonly deps: EditorDependencies;
  protected document: Document | null = null;

  constructor(deps: EditorDependencies) {
    this.deps = deps;
  }

  getDocument(): Document | null {
    return this.document;
  }

  setDocument(document: Document | null): void {
    this.document = document;
  }

  requireDocument(): Document {
    if (this.document === null) {
      throw new Error('not implemented: requireDocument');
    }
    return this.document;
  }

  init(_width?: number, _height?: number): string {
    throw new Error('not implemented: init');
  }
  read(_file: string): string {
    throw new Error('not implemented: read');
  }
  save(_file?: string): string {
    throw new Error('not implemented: save');
  }
  canvas(_width?: number, _height?: number): string {
    throw new Error('not implemented: canvas');
  }
  createShape(_type: string, _id: string, _args: readonly string[]): string {
    throw new Error('not implemented: createShape');
  }
  deleteShape(_id: string): string {
    throw new Error('not implemented: deleteShape');
  }
  moveShape(_id: string, _dx: number, _dy: number): string {
    throw new Error('not implemented: moveShape');
  }
  scaleShape(_id: string, _factor: number): string {
    throw new Error('not implemented: scaleShape');
  }
  setAttribute(_id: string, _name: string, _value: string): string {
    throw new Error('not implemented: setAttribute');
  }
  groupShapes(_newId: string, _ids: readonly string[]): string {
    throw new Error('not implemented: groupShapes');
  }
  ungroupShape(_id: string): string {
    throw new Error('not implemented: ungroupShape');
  }
  addToGroup(_containerId: string, _id: string): string {
    throw new Error('not implemented: addToGroup');
  }
  bringToFront(_id: string): string {
    throw new Error('not implemented: bringToFront');
  }
  sendToBack(_id: string): string {
    throw new Error('not implemented: sendToBack');
  }
  undo(): string {
    throw new Error('not implemented: undo');
  }
  redo(): string {
    throw new Error('not implemented: redo');
  }
}
