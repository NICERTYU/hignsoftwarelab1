import type { Document } from '../domain/Document.ts';

/**
 * Narrow editor facade exposed to `Command` plugins inside `CommandContext`.
 * Matches `EditorApi` without creating a circular layer dependency on `kernel/editor`.
 */
export interface CommandEditorPort {
  init(width?: number, height?: number): string;
  read(file: string): string;
  save(file?: string): string;
  canvas(width?: number, height?: number): string;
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
  getDocument(): Document | null;
  requireDocument(): Document;
}

/**
 * Services provided to every `Command.execute()` invocation.
 */
export interface CommandContext {
  readonly editor: CommandEditorPort;
  getDocument(): Document | null;
  requireDocument(): Document;
  formatTree(rootId?: string): string;
  formatShow(shapeId: string): string;
  formatHelp(): string;
}

/**
 * Extension point 2: provides one CLI command and its `help` metadata.
 */
export interface Command {
  /** Primary command name typed by the user, e.g. `stats`, `dir`, `create`. */
  readonly name: string;
  /** Syntax displayed in `help` and `usage: ...` errors. */
  readonly syntax: string;
  /** One-line description displayed in `help`. */
  readonly description: string;
  /** Optional help section heading (defaults to `Plugins`). */
  readonly section?: string;
  /**
   * When `true`, the dispatcher enforces `requireDocument()` before invoking `execute`,
   * preserving Phase 1's error priority (`no document` before `usage:`).
   */
  readonly requiresDocument?: boolean;
  /** Executes the command with parsed arguments (excluding command name) and returns output text. */
  execute(args: readonly string[], context: CommandContext): string;
}
