import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import type { Container } from './Container.ts';

/** One serialisable attribute of a shape, e.g. `['x', '10']`. */
export type AttributeEntry = readonly [name: string, value: string];

/** Attributes shared by every shape (leaf or container), in serialisation order. */
const PRESENTATION_ATTRIBUTES: readonly string[] = ['fill', 'stroke', 'stroke-width'];

/**
 * Base class of every drawable node in the document model.
 *
 * Extension hooks for plugins (polymorphic, zero concrete type knowledge in kernel):
 * - `shapeKind`: semantic kind (defaults to `typeName`; composite plugins override e.g. `'box'`).
 * - `extraSvgAttributes()`: additional SVG attributes emitted right after `id` (e.g. `data-kind="box"`).
 */
export abstract class Shape {
  readonly #id: string;
  #parent: Container | null = null;
  readonly #presentation = new Map<string, string>();

  protected constructor(id: string) {
    this.#id = id;
  }

  get id(): string {
    return this.#id;
  }

  get parent(): Container | null {
    return this.#parent;
  }

  /** Composite marker: leaves are `false`, containers override to `true`. */
  get isContainer(): boolean {
    return false;
  }

  /** Stable human readable name used by every command response, e.g. `rect#r1`. */
  get label(): string {
    return `${this.typeName}#${this.#id}`;
  }

  /** Semantic kind identifier (defaults to `typeName`; plugins like `box` override). */
  get shapeKind(): string {
    return this.typeName;
  }

  abstract get typeName(): string;

  /** Shifts every position attribute by `(dx, dy)`. Containers recurse. */
  abstract translate(dx: number, dy: number): void;

  /** Multiplies every numeric geometry attribute by `factor`. Containers recurse. */
  abstract scaleGeometry(factor: number): void;

  /** Geometry attributes in serialisation order, already formatted. */
  abstract geometryEntries(): readonly AttributeEntry[];

  /** Extra SVG metadata attributes (e.g. `data-kind`), emitted right after `id`. */
  extraSvgAttributes(): readonly AttributeEntry[] {
    return [];
  }

  /** Compact geometry summary appended to the `tree` label. */
  abstract treeGeometry(): string;

  /** Detail lines printed by `show` (geometry and, for text, its content). */
  abstract showDetailLines(): readonly string[];

  /** Sets a whitelisted shape-specific attribute; returns false when unknown. */
  protected abstract setOwnAttribute(name: string, value: string): boolean;

  /** Reads a shape-specific attribute as a formatted string. */
  protected abstract readOwnAttribute(name: string): string | undefined;

  /** Returns a detached deep copy of this shape (children included for containers). */
  protected abstract createClone(): Shape;

  /**
   * Sets a whitelisted attribute.
   * Presentation attributes are handled by this base class; geometry and text
   * attributes are delegated to the concrete shape.
   */
  setAttribute(name: string, value: string): void {
    if (Shape.isPresentationAttribute(name)) {
      if (name === 'stroke-width') {
        this.#presentation.set(name, NumberFormat.format(NumberFormat.parse(value)));
        return;
      }
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        throw new CommandError(`invalid attribute value: ${name}`);
      }
      this.#presentation.set(name, trimmed);
      return;
    }
    if (this.setOwnAttribute(name, value)) {
      return;
    }
    throw new CommandError(`unknown attribute: ${name}`);
  }

  /** Reads any whitelisted attribute, used to build undo feedback. */
  readAttribute(name: string): string | undefined {
    if (Shape.isPresentationAttribute(name)) {
      return this.#presentation.get(name);
    }
    return this.readOwnAttribute(name);
  }

  get presentationEntries(): readonly AttributeEntry[] {
    const entries: AttributeEntry[] = [];
    for (const name of PRESENTATION_ATTRIBUTES) {
      const value = this.#presentation.get(name);
      if (value !== undefined) {
        entries.push([name, value]);
      }
    }
    return entries;
  }

  /** Lines used by `show`: detail lines plus the presentation attributes. */
  showLines(): readonly string[] {
    const lines: string[] = [...this.showDetailLines()];
    const presentation = this.presentationEntries
      .map(([name, value]) => `${name}=${value}`)
      .join(' ');
    if (presentation.length > 0) {
      lines.push(presentation);
    }
    return lines;
  }

  /** Deep copy used as a memento by the undo/redo engine. */
  clone(): Shape {
    const copy = this.createClone();
    copy.#parent = null;
    copy.#presentation.clear();
    for (const [name, value] of this.#presentation) {
      copy.#presentation.set(name, value);
    }
    return copy;
  }

  /** @internal Reparenting hook. Use `Document.attach` / `Document.detach`. */
  attachToParent(parent: Container | null): void {
    this.#parent = parent;
  }

  private static isPresentationAttribute(name: string): boolean {
    return PRESENTATION_ATTRIBUTES.includes(name);
  }
}
