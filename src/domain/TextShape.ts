import { CommandError } from './CommandError.ts';
import { NumberFormat } from './NumberFormat.ts';
import { Shape } from './Shape.ts';
import { TextFormat } from './TextFormat.ts';
import type { AttributeEntry } from './Shape.ts';

/**
 * A `<text>` element: an anchor point plus the text payload.
 *
 * The payload is an own attribute named `text` (the command `set` whitelist
 * uses that name) and is exposed through `readAttribute('text')`, because the
 * frozen `Shape` interface has no dedicated content getter. It is NOT part of
 * `geometryEntries()`: in SVG the payload is child text, not an attribute.
 */
export class TextShape extends Shape {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'text';
  /** Required params (x, y, content), used by the factory to split `in <id>`. */
  static readonly minimumArgumentCount = 3;

  private static readonly USAGE =
    'usage: create text <id> <x> <y> "<content>" [in <containerId>]';

  #x: number;
  #y: number;
  #content: string;

  constructor(id: string, x: number, y: number, content: string) {
    super(id);
    this.#x = x;
    this.#y = y;
    this.#content = content;
  }

  override get typeName(): string {
    return 'text';
  }

  override translate(dx: number, dy: number): void {
    this.#x += dx;
    this.#y += dy;
  }

  override scaleGeometry(factor: number): void {
    this.#x *= factor;
    this.#y *= factor;
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [
      ['x', NumberFormat.format(this.#x)],
      ['y', NumberFormat.format(this.#y)],
    ];
  }

  override treeGeometry(): string {
    return `${NumberFormat.point(this.#x, this.#y)} ${TextFormat.quote(this.#content)}`;
  }

  override showDetailLines(): readonly string[] {
    const geometry = this.geometryEntries()
      .map(([name, value]) => `${name}=${value}`)
      .join(' ');
    return [geometry, `text=${TextFormat.quote(this.#content)}`];
  }

  protected override setOwnAttribute(name: string, value: string): boolean {
    switch (name) {
      case 'x':
        this.#x = NumberFormat.parse(value);
        return true;
      case 'y':
        this.#y = NumberFormat.parse(value);
        return true;
      case 'text':
        // Text content is an arbitrary string; empty content is allowed.
        this.#content = value;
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
      case 'text':
        return this.#content;
      default:
        return undefined;
    }
  }

  protected override createClone(): TextShape {
    return new TextShape(this.id, this.#x, this.#y, this.#content);
  }

  /** Static factory side: exactly three params, content may be any string. */
  static create(id: string, args: readonly string[]): TextShape {
    const [x, y, content] = args;
    if (args.length !== TextShape.minimumArgumentCount || x === undefined || y === undefined || content === undefined) {
      throw new CommandError(TextShape.USAGE);
    }
    return new TextShape(id, NumberFormat.parse(x), NumberFormat.parse(y), content);
  }
}
