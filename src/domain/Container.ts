import { Shape } from './Shape.ts';

/**
 * Base class of composite nodes (`g` containers and the document root).
 *
 * Containers own an ordered list of children and implement the Composite
 * pattern: `translate` / `scaleGeometry` recurse into every child, so all
 * commands treat a container exactly like a leaf shape.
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

  indexOfChild(child: Shape): number {
    return this.#children.indexOf(child);
  }

  override translate(_dx: number, _dy: number): void {
    for (const child of this.#children) {
      child.translate(_dx, _dy);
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
