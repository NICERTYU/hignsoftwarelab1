import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import { Shape } from './Shape.ts';
import type { AttributeEntry } from './Shape.ts';

/**
 * A `<rect>`: an axis-aligned rectangle defined by its top-left corner and size.
 *
 * Geometry is stored as numbers so that `translate` / `scaleGeometry` never
 * parse or render strings; formatting happens only at the boundary
 * (`geometryEntries` / `treeGeometry` / `showDetailLines`).
 */
export class Rect extends Shape {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'rect';
  /** Required params, used by the factory to split a trailing `in <id>` clause. */
  static readonly minimumArgumentCount = 4;

  private static readonly USAGE =
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]';

  #x: number;
  #y: number;
  #width: number;
  #height: number;

  constructor(id: string, x: number, y: number, width: number, height: number) {
    super(id);
    this.#x = x;
    this.#y = y;
    this.#width = width;
    this.#height = height;
  }

  override get typeName(): string {
    return 'rect';
  }

  /** Only the position attributes move: `width`/`height` are size. */
  override translate(dx: number, dy: number): void {
    this.#x += dx;
    this.#y += dy;
  }

  /** Every numeric geometry attribute is multiplied by `factor`. */
  override scaleGeometry(factor: number): void {
    this.#x *= factor;
    this.#y *= factor;
    this.#width *= factor;
    this.#height *= factor;
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [
      ['x', NumberFormat.format(this.#x)],
      ['y', NumberFormat.format(this.#y)],
      ['width', NumberFormat.format(this.#width)],
      ['height', NumberFormat.format(this.#height)],
    ];
  }

  override treeGeometry(): string {
    return `x=${NumberFormat.format(this.#x)} y=${NumberFormat.format(this.#y)} w=${NumberFormat.format(this.#width)} h=${NumberFormat.format(this.#height)}`;
  }

  override showDetailLines(): readonly string[] {
    return [this.geometryEntries().map(([name, value]) => `${name}=${value}`).join(' ')];
  }

  protected override setOwnAttribute(name: string, value: string): boolean {
    switch (name) {
      case 'x':
        this.#x = NumberFormat.parse(value);
        return true;
      case 'y':
        this.#y = NumberFormat.parse(value);
        return true;
      case 'width':
        this.#width = NumberFormat.parse(value);
        return true;
      case 'height':
        this.#height = NumberFormat.parse(value);
        return true;
      default:
        return false;
    }
  }

  protected override readOwnAttribute(name: string): string | undefined {
    switch (name) {
      case 'x':
        return NumberFormat.format(this.#x);
      case 'y':
        return NumberFormat.format(this.#y);
      case 'width':
        return NumberFormat.format(this.#width);
      case 'height':
        return NumberFormat.format(this.#height);
      default:
        return undefined;
    }
  }

  protected override createClone(): Rect {
    return new Rect(this.id, this.#x, this.#y, this.#width, this.#height);
  }

  /**
   * Static factory side consumed by `ShapeFactory`: parses and validates the
   * create command params (optional fifth param is `fill`).
   */
  static create(id: string, args: readonly string[]): Rect {
    const [x, y, width, height, fill] = args;
    if (
      args.length > Rect.minimumArgumentCount + 1 ||
      x === undefined ||
      y === undefined ||
      width === undefined ||
      height === undefined
    ) {
      throw new CommandError(Rect.USAGE);
    }
    const shape = new Rect(
      id,
      NumberFormat.parse(x),
      NumberFormat.parse(y),
      NumberFormat.parse(width),
      NumberFormat.parse(height),
    );
    if (fill !== undefined) {
      shape.setAttribute('fill', fill);
    }
    return shape;
  }
}
