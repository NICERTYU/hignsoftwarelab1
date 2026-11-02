import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import { Shape } from './Shape.ts';
import type { AttributeEntry } from './Shape.ts';

/** A `<line>`: two endpoints, `(x1,y1)` -> `(x2,y2)`. */
export class Line extends Shape {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'line';
  /** Required params, used by the factory to split a trailing `in <id>` clause. */
  static readonly minimumArgumentCount = 4;

  private static readonly USAGE =
    'usage: create line <id> <x1> <y1> <x2> <y2> [stroke] [in <containerId>]';

  #x1: number;
  #y1: number;
  #x2: number;
  #y2: number;

  constructor(id: string, x1: number, y1: number, x2: number, y2: number) {
    super(id);
    this.#x1 = x1;
    this.#y1 = y1;
    this.#x2 = x2;
    this.#y2 = y2;
  }

  override get typeName(): string {
    return 'line';
  }

  /** Both endpoints move; a line has no separate size. */
  override translate(dx: number, dy: number): void {
    this.#x1 += dx;
    this.#y1 += dy;
    this.#x2 += dx;
    this.#y2 += dy;
  }

  override scaleGeometry(factor: number): void {
    this.#x1 *= factor;
    this.#y1 *= factor;
    this.#x2 *= factor;
    this.#y2 *= factor;
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [
      ['x1', NumberFormat.format(this.#x1)],
      ['y1', NumberFormat.format(this.#y1)],
      ['x2', NumberFormat.format(this.#x2)],
      ['y2', NumberFormat.format(this.#y2)],
    ];
  }

  override treeGeometry(): string {
    return `${NumberFormat.point(this.#x1, this.#y1)} -> ${NumberFormat.point(this.#x2, this.#y2)}`;
  }

  override showDetailLines(): readonly string[] {
    return [this.geometryEntries().map(([name, value]) => `${name}=${value}`).join(' ')];
  }

  protected override setOwnAttribute(name: string, value: string): boolean {
    switch (name) {
      case 'x1':
        this.#x1 = NumberFormat.parse(value);
        return true;
      case 'y1':
        this.#y1 = NumberFormat.parse(value);
        return true;
      case 'x2':
        this.#x2 = NumberFormat.parse(value);
        return true;
      case 'y2':
        this.#y2 = NumberFormat.parse(value);
        return true;
      default:
        return false;
    }
  }

  protected override readOwnAttribute(name: string): string | undefined {
    switch (name) {
      case 'x1':
        return NumberFormat.format(this.#x1);
      case 'y1':
        return NumberFormat.format(this.#y1);
      case 'x2':
        return NumberFormat.format(this.#x2);
      case 'y2':
        return NumberFormat.format(this.#y2);
      default:
        return undefined;
    }
  }

  protected override createClone(): Line {
    return new Line(this.id, this.#x1, this.#y1, this.#x2, this.#y2);
  }

  /** Static factory side: optional fifth param is `stroke`. */
  static create(id: string, args: readonly string[]): Line {
    const [x1, y1, x2, y2, stroke] = args;
    if (
      args.length > Line.minimumArgumentCount + 1 ||
      x1 === undefined ||
      y1 === undefined ||
      x2 === undefined ||
      y2 === undefined
    ) {
      throw new CommandError(Line.USAGE);
    }
    const shape = new Line(
      id,
      NumberFormat.parse(x1),
      NumberFormat.parse(y1),
      NumberFormat.parse(x2),
      NumberFormat.parse(y2),
    );
    if (stroke !== undefined) {
      shape.setAttribute('stroke', stroke);
    }
    return shape;
  }
}
