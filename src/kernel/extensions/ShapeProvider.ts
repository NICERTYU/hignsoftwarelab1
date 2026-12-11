import type { Shape } from '../domain/Shape.ts';
import type { SvgElementNode } from './SvgElementNode.ts';

/**
 * Capability passed to `ShapeProvider.create` so composite shape plugins (like `box`)
 * can instantiate child shapes (like `rect` / `text`) through the kernel registry
 * without importing sibling shape plugins.
 */
export interface ShapeCreateContext {
  hasShapeType(type: string): boolean;
  createShape(type: string, id: string, args: readonly string[]): Shape;
}

/**
 * Capability passed to `ShapeProvider.deserialize` by the SVG parser.
 */
export interface SvgDeserializeContext extends ShapeCreateContext {
  /** Recursively parses one child XML element; returns `null` for ignored metadata tags. */
  parseChild(element: SvgElementNode): Shape | null;
  /** Parses a required finite numeric XML attribute or throws `invalid svg: ...`. */
  parseNumber(raw: string, tag: string): number;
  /** Reads a required XML attribute or throws `invalid svg: missing attribute ...`. */
  requireAttribute(element: SvgElementNode, attribute: string, tag: string): string;
  /** Applies SVG presentation attributes (`fill`, `stroke`, `stroke-width`) onto `shape`. */
  applyPresentation(shape: Shape, tag: string, element: SvgElementNode): void;
  /** Rejects non-metadata child elements on leaf shapes. */
  rejectUnexpectedChildren(element: SvgElementNode): void;
  /** Records a non-fatal read warning (prefixed with `warning: ` by Editor). */
  addWarning(message: string): void;
}

/**
 * Extension point 1: provides one shape type (CLI creation + SVG deserialization).
 */
export interface ShapeProvider {
  /** Type identifier typed in `create <typeId> ...`, e.g. `rect`, `g`, `box`. */
  readonly typeId: string;
  /** Underlying SVG element tag name, e.g. `rect`, `g` (`box` serializes as `<g>`). */
  readonly svgTag: string;
  /** Optional `data-kind` attribute value distinguishing composite kinds sharing an SVG tag. */
  readonly dataKind?: string;
  /** Minimum positional CLI arguments, used to disambiguate trailing `in <containerId>`. */
  readonly minimumArgumentCount: number;
  /** Validates CLI params and creates a detached shape (or composite subtree). */
  create(id: string, args: readonly string[], context: ShapeCreateContext): Shape;
  /** Reads an SVG XML element into a detached shape (or composite subtree). */
  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Shape;
}
