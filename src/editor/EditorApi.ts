import type { Document } from '../domain/Document.ts';

/**
 * Everything the CLI layer is allowed to ask the editor (ports & adapters).
 *
 * All methods return the exact success feedback line(s) to print. Expected
 * failures are thrown as `CommandError` and rendered by the CLI as
 * `error: <message>`.
 */
export interface EditorApi {
  // --- document commands (undo/redo becomes forbidden until the next edit) ---
  init(width?: number, height?: number): string;
  read(file: string): string;
  save(file?: string): string;
  canvas(width?: number, height?: number): string;

  // --- edit commands (one command == one undo unit) ---
  createShape(type: string, id: string, args: readonly string[]): string;
  deleteShape(id: string): string;
  moveShape(id: string, dx: number, dy: number): string;
  scaleShape(id: string, factor: number): string;
  setAttribute(id: string, name: string, value: string): string;
  groupShapes(newId: string, ids: readonly string[]): string;
  ungroupShape(id: string): string;
  addToGroup(containerId: string, id: string): string;
  bringToFront(id: string): string;
  sendToBack(id: string): string;

  undo(): string;
  redo(): string;

  // --- read access for display commands (tree / show) ---
  getDocument(): Document | null;
  requireDocument(): Document;
}
