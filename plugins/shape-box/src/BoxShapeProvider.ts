import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import { NumberFormat } from '../../../src/kernel/domain/NumberFormat.ts';
import type { Shape } from '../../../src/kernel/domain/Shape.ts';
import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { BoxShape } from './BoxShape.ts';

/**
 * `ShapeProvider` for composite `box` shapes (`create box <id> <x> <y> <w> <h> "<label>" [fill] [in <containerId>]`).
 *
 * Constructs inner `<id>-rect` and `<id>-label` strictly through the kernel's
 * `ShapeCreateContext` without importing sibling shape plugins. On SVG read-back,
 * enforces ADR-002 strict validation: malformed boxes reject the entire read.
 */
export class BoxShapeProvider implements ShapeProvider {
  readonly typeId = 'box';
  readonly svgTag = 'g';
  readonly dataKind = 'box';
  readonly minimumArgumentCount = 5;

  private static readonly USAGE =
    'usage: create box <id> <x> <y> <w> <h> "<label>" [fill] [in <containerId>]';

  readonly #defaultFill: string | undefined;

  constructor(defaultFill?: string) {
    this.#defaultFill = defaultFill;
  }

  create(id: string, args: readonly string[], context: ShapeCreateContext): BoxShape {
    const [rawX, rawY, rawW, rawH, label, explicitFill] = args;
    if (
      args.length < this.minimumArgumentCount ||
      args.length > this.minimumArgumentCount + 1 ||
      rawX === undefined ||
      rawY === undefined ||
      rawW === undefined ||
      rawH === undefined ||
      label === undefined
    ) {
      throw new CommandError(BoxShapeProvider.USAGE);
    }

    const x = NumberFormat.parse(rawX);
    const y = NumberFormat.parse(rawY);
    const width = NumberFormat.parse(rawW);
    const height = NumberFormat.parse(rawH);

    const fill = explicitFill ?? this.#defaultFill;
    const rectArgs = [
      NumberFormat.format(x),
      NumberFormat.format(y),
      NumberFormat.format(width),
      NumberFormat.format(height),
    ];
    if (fill !== undefined) {
      rectArgs.push(fill);
    }

    const textX = x + 20;
    const textY = y + height / 2 + 5;
    const rect = context.createShape('rect', `${id}-rect`, rectArgs);
    const text = context.createShape('text', `${id}-label`, [
      NumberFormat.format(textX),
      NumberFormat.format(textY),
      label,
    ]);

    const box = new BoxShape(id);
    box.appendChild(rect);
    box.appendChild(text);
    return box;
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): BoxShape {
    const parsedChildren: Shape[] = [];
    for (const childElement of element.children) {
      const child = context.parseChild(childElement);
      if (child !== null) {
        parsedChildren.push(child);
      }
    }

    const expectedRectId = `${id}-rect`;
    const expectedLabelId = `${id}-label`;
    const rectPart = parsedChildren.find((child) => child.id === expectedRectId);
    const labelPart = parsedChildren.find((child) => child.id === expectedLabelId);

    if (rectPart === undefined) {
      throw new CommandError(`invalid svg: invalid box "${id}": missing required part "${expectedRectId}"`);
    }
    if (rectPart.typeName !== 'rect') {
      throw new CommandError(
        `invalid svg: invalid box "${id}": required part "${expectedRectId}" must be <rect>, got <${rectPart.typeName}>`,
      );
    }
    if (labelPart === undefined) {
      throw new CommandError(`invalid svg: invalid box "${id}": missing required part "${expectedLabelId}"`);
    }
    if (labelPart.typeName !== 'text') {
      throw new CommandError(
        `invalid svg: invalid box "${id}": required part "${expectedLabelId}" must be <text>, got <${labelPart.typeName}>`,
      );
    }

    const box = new BoxShape(id);
    context.applyPresentation(box, 'g', element);
    for (const child of parsedChildren) {
      box.appendChild(child);
    }
    return box;
  }
}
