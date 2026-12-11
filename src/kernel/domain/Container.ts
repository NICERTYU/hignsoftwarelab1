import { Shape } from './Shape.ts';

/**
 * Base class of composite nodes (`g` containers, plugin composites and the canvas root).
 *
 * Extension hooks for composite plugins:
 * - `canUngroup()`: return `false` to refuse `ungroup` (`cannot ungroup composite shape: <id>`).
 * - `validateChildRemoval(child)`: throw `CommandError` to protect required internal subparts
 *   against `delete` / `addto` / `group` removal while leaving z-order reordering untouched.
 */
export abstract class Container extends Shape {
  readonly #children: Shape[] = [];

  protected constructor(id: string) {
    super(id);
  }

  get children(): readonly Shape[] {
    return this.#children;
  }

  override get isContainer(): boolean {
    return true;
  }

  /** Whether `ungroup` may dissolve this container. Composite plugins override to `false`. */
  canUngroup(): boolean {
    return true;
  }

  /**
   * Called before a direct child is detached out of this container (`delete`, `group`,
   * cross-parent `addto`). Subclasses override to enforce structural invariants.
   */
  validateChildRemoval(_child: Shape): void {
    // Plain containers allow removing any child.
  }

  appendChild(child: Shape): void {
    this.insertChild(this.#children.length, child);
  }

  insertChild(index: number, child: Shape): void {
    if (child.parent !== null) {
      throw new Error(`shape ${child.label} is already attached to a container`);
    }
    child.attachToParent(this);
    this.#children.splice(index, 0, child);
  }

  /** Removes `child` and returns its former index, or -1 when not a child. */
  removeChild(child: Shape): number {
    const index = this.#children.indexOf(child);
    if (index < 0) {
      return -1;
    }
    this.#children.splice(index, 1);
    child.attachToParent(null);
    return index;
  }

  /** Reorders an existing direct child within this container without leaving the parent. */
  moveChildToIndex(child: Shape, targetIndex: number): void {
    const currentIndex = this.#children.indexOf(child);
    if (currentIndex < 0) {
      throw new Error(`shape ${child.label} is not a child of ${this.label}`);
    }
    this.#children.splice(currentIndex, 1);
    const clamped = Math.max(0, Math.min(targetIndex, this.#children.length));
    this.#children.splice(clamped, 0, child);
  }

  indexOfChild(child: Shape): number {
    return this.#children.indexOf(child);
  }

  override translate(dx: number, dy: number): void {
    for (const child of this.#children) {
      child.translate(dx, dy);
    }
  }

  override scaleGeometry(factor: number): void {
    for (const child of this.#children) {
      child.scaleGeometry(factor);
    }
  }

  override clone(): Container {
    const copy = super.clone() as Container;
    for (const child of this.#children) {
      copy.appendChild(child.clone());
    }
    return copy;
  }
}
