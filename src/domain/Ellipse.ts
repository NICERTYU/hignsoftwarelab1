import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import { Shape } from './Shape.ts';
import type { AttributeEntry } from './Shape.ts';

/** An `<ellipse>`: centre point plus the two radii. */
export class Ellipse extends Shape {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'ellipse';
  /** Required params, used by the factory to split a trailing `in <id>` clause. */
  static readonly minimumArgumentCount = 4;

  private static readonly USAGE =
    'usage: create ellipse <id> <cx> <cy> <rx> <ry> [fill] [in <containerId>]';

  #cx: number;
  #cy: number;
  #rx: number;
  #ry: number;

  constructor(id: string, cx: number, cy: number, rx: number, ry: number) {
    super(id);
    this.#cx = cx;
    this.#cy = cy;
    this.#rx = rx;
    this.#ry = ry;
  }

  override get typeName(): string {
    return 'ellipse';
  }

  override translate(dx: number, dy: number): void {
    this.#cx += dx;
    this.#cy += dy;
  }

  override scaleGeometry(factor: number): void {
    this.#cx *= factor;
    this.#cy *= factor;
    this.#rx *= factor;
    this.#ry *= factor;
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [
      ['cx', NumberFormat.format(this.#cx)],
      ['cy', NumberFormat.format(this.#cy)],
      ['rx', NumberFormat.format(this.#rx)],
      ['ry', NumberFormat.format(this.#ry)],
    ];
  }

  override treeGeometry(): string {
    return `cx=${NumberFormat.format(this.#cx)} cy=${NumberFormat.format(this.#cy)} rx=${NumberFormat.format(this.#rx)} ry=${NumberFormat.format(this.#ry)}`;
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
      case 'rx':
        this.#rx = NumberFormat.parse(value);
        return true;
      case 'ry':
        this.#ry = NumberFormat.parse(value);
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
      case 'rx':
        return NumberFormat.format(this.#rx);
      case 'ry':
        return NumberFormat.format(this.#ry);
      default:
        return undefined;
    }
  }

  protected override createClone(): Ellipse {
    return new Ellipse(this.id, this.#cx, this.#cy, this.#rx, this.#ry);
  }

  /** Static factory side: optional fifth param is `fill`. */
  static create(id: string, args: readonly string[]): Ellipse {
    const [cx, cy, rx, ry, fill] = args;
    if (
      args.length > Ellipse.minimumArgumentCount + 1 ||
      cx === undefined ||
      cy === undefined ||
      rx === undefined ||
      ry === undefined
    ) {
      throw new CommandError(Ellipse.USAGE);
    }
    const shape = new Ellipse(
      id,
      NumberFormat.parse(cx),
      NumberFormat.parse(cy),
      NumberFormat.parse(rx),
      NumberFormat.parse(ry),
    );
    if (fill !== undefined) {
      shape.setAttribute('fill', fill);
    }
    return shape;
  }
}
