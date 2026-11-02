import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import { Shape } from './Shape.ts';
import type { AttributeEntry } from './Shape.ts';

/** A `<circle>`: centre point plus radius. */
export class Circle extends Shape {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'circle';
  /** Required params, used by the factory to split a trailing `in <id>` clause. */
  static readonly minimumArgumentCount = 3;

  private static readonly USAGE =
    'usage: create circle <id> <cx> <cy> <r> [fill] [in <containerId>]';

  #cx: number;
  #cy: number;
  #r: number;

  constructor(id: string, cx: number, cy: number, r: number) {
    super(id);
    this.#cx = cx;
    this.#cy = cy;
    this.#r = r;
  }

  override get typeName(): string {
    return 'circle';
  }

  /** Only the centre moves; the radius is a size. */
  override translate(dx: number, dy: number): void {
    this.#cx += dx;
    this.#cy += dy;
  }

  override scaleGeometry(factor: number): void {
    this.#cx *= factor;
    this.#cy *= factor;
    this.#r *= factor;
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [
      ['cx', NumberFormat.format(this.#cx)],
      ['cy', NumberFormat.format(this.#cy)],
      ['r', NumberFormat.format(this.#r)],
    ];
  }

  override treeGeometry(): string {
    return `cx=${NumberFormat.format(this.#cx)} cy=${NumberFormat.format(this.#cy)} r=${NumberFormat.format(this.#r)}`;
  }

  override showDetailLines(): readonly string[] {
    return [this.geometryEntries().map(([name, value]) => `${name}=${value}`).join(' ')];
  }

  protected override setOwnAttribute(name: string, value: string): boolean {
    switch (name) {
      case 'cx':
        this.#cx = NumberFormat.parse(value);
        return true;
      case 'cy':
        this.#cy = NumberFormat.parse(value);
        return true;
      case 'r':
        this.#r = NumberFormat.parse(value);
        return true;
      default:
        return false;
    }
  }

  protected override readOwnAttribute(name: string): string | undefined {
    switch (name) {
      case 'cx':
        return NumberFormat.format(this.#cx);
      case 'cy':
        return NumberFormat.format(this.#cy);
      case 'r':
        return NumberFormat.format(this.#r);
      default:
        return undefined;
    }
  }

  protected override createClone(): Circle {
    return new Circle(this.id, this.#cx, this.#cy, this.#r);
  }

  /** Static factory side: optional fourth param is `fill`. */
  static create(id: string, args: readonly string[]): Circle {
    const [cx, cy, r, fill] = args;
    if (
      args.length > Circle.minimumArgumentCount + 1 ||
      cx === undefined ||
      cy === undefined ||
      r === undefined
    ) {
      throw new CommandError(Circle.USAGE);
    }
    const shape = new Circle(id, NumberFormat.parse(cx), NumberFormat.parse(cy), NumberFormat.parse(r));
    if (fill !== undefined) {
      shape.setAttribute('fill', fill);
    }
    return shape;
  }
}
