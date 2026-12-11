import { Canvas } from './Canvas.ts';
import { CommandError } from './CommandError.ts';
import type { Container } from './Container.ts';
import type { Shape } from './Shape.ts';

/** Where a detached shape used to live, captured before it was removed. */
export interface DetachedShapeLocation {
  readonly parent: Container;
  readonly index: number;
}

/**
 * The document model: canvas size, root container, id index and source path.
 *
 * The id index is the single source of truth for global id uniqueness. Only
 * `attach` / `detach` / `reorder` mutate the tree, enforcing both id uniqueness
 * and container child-removal invariants before mutating.
 */
export class Document {
  #width: number;
  #height: number;
  readonly #root = new Canvas();
  readonly #shapesById = new Map<string, Shape>();
  #sourcePath: string | null = null;

  constructor(width = 800, height = 600) {
    this.#width = Document.validateDimension(width);
    this.#height = Document.validateDimension(height);
  }

  get width(): number {
    return this.#width;
  }

  get height(): number {
    return this.#height;
  }

  get root(): Canvas {
    return this.#root;
  }

  get sourcePath(): string | null {
    return this.#sourcePath;
  }

  setSourcePath(path: string | null): void {
    this.#sourcePath = path;
  }

  resize(width: number, height: number): void {
    this.#width = Document.validateDimension(width);
    this.#height = Document.validateDimension(height);
  }

  find(id: string): Shape | undefined {
    return this.#shapesById.get(id);
  }

  /** Looks a shape up by id and throws `no such shape: <id>` when missing. */
  require(id: string): Shape {
    const shape = this.#shapesById.get(id);
    if (shape === undefined) {
      throw new CommandError(`no such shape: ${id}`);
    }
    return shape;
  }

  has(id: string): boolean {
    return this.#shapesById.has(id);
  }

  ensureIdAvailable(id: string): void {
    if (this.#shapesById.has(id)) {
      throw new CommandError(`id already exists: ${id}`);
    }
  }

  /**
   * Attaches a shape (with its whole subtree) at `index` of `parent` and
   * registers every id it contains. Validates all subtree ids (against both
   * the document and intra-subtree duplicates) before any mutation.
   */
  attach(shape: Shape, parent: Container, index?: number): void {
    this.#assertSubtreeIdsAvailable(shape, new Set<string>());
    parent.insertChild(index ?? parent.children.length, shape);
    this.#registerSubtree(shape);
  }

  /**
   * Detaches a shape (with its whole subtree) and unregisters its ids.
   * Enforces `parent.validateChildRemoval(shape)` before mutating.
   */
  detach(shape: Shape): DetachedShapeLocation {
    const parent = shape.parent;
    if (parent === null) {
      throw new Error(`shape ${shape.label} is not attached to the document`);
    }
    parent.validateChildRemoval(shape);
    const index = parent.removeChild(shape);
    this.#unregisterSubtree(shape);
    return { parent, index: index < 0 ? 0 : index };
  }

  /** Reorders an attached shape within its current parent without detaching it. */
  reorder(shape: Shape, targetIndex: number): void {
    const parent = shape.parent;
    if (parent === null) {
      throw new Error(`shape ${shape.label} is not attached to the document`);
    }
    parent.moveChildToIndex(shape, targetIndex);
  }

  /** Number of shape elements (root excluded), as reported by `save`/`read`. */
  countElements(): number {
    let count = 0;
    const visit = (container: Container): void => {
      for (const child of container.children) {
        count += 1;
        if (child.isContainer) {
          visit(child as Container);
        }
      }
    };
    visit(this.#root);
    return count;
  }

  /** Deep copy used as a memento by the undo/redo engine. */
  clone(): Document {
    const copy = new Document(this.#width, this.#height);
    copy.#sourcePath = this.#sourcePath;
    for (const child of this.#root.children) {
      copy.attach(child.clone(), copy.#root);
    }
    return copy;
  }

  #assertSubtreeIdsAvailable(shape: Shape, seenInSubtree: Set<string>): void {
    if (this.#shapesById.has(shape.id) || seenInSubtree.has(shape.id)) {
      throw new CommandError(`id already exists: ${shape.id}`);
    }
    seenInSubtree.add(shape.id);
    if (shape.isContainer) {
      for (const child of (shape as Container).children) {
        this.#assertSubtreeIdsAvailable(child, seenInSubtree);
      }
    }
  }

  #registerSubtree(shape: Shape): void {
    if (this.#shapesById.has(shape.id)) {
      throw new CommandError(`id already exists: ${shape.id}`);
    }
    this.#shapesById.set(shape.id, shape);
    if (shape.isContainer) {
      for (const child of (shape as Container).children) {
        this.#registerSubtree(child);
      }
    }
  }

  #unregisterSubtree(shape: Shape): void {
    this.#shapesById.delete(shape.id);
    if (shape.isContainer) {
      for (const child of (shape as Container).children) {
        this.#unregisterSubtree(child);
      }
    }
  }

  private static validateDimension(value: number): number {
    if (!Number.isFinite(value) || value <= 0) {
      throw new CommandError('invalid canvas size');
    }
    return value;
  }
}
