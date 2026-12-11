import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { Line } from './Line.ts';

/** `ShapeProvider` for `<line>` elements. */
export class LineProvider implements ShapeProvider {
  readonly typeId = Line.typeId;
  readonly svgTag = 'line';
  readonly minimumArgumentCount = Line.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): Line {
    return Line.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Line {
    const x1 = context.parseNumber(context.requireAttribute(element, 'x1', 'line'), 'line');
    const y1 = context.parseNumber(context.requireAttribute(element, 'y1', 'line'), 'line');
    const x2 = context.parseNumber(context.requireAttribute(element, 'x2', 'line'), 'line');
    const y2 = context.parseNumber(context.requireAttribute(element, 'y2', 'line'), 'line');
    const shape = new Line(id, x1, y1, x2, y2);
    context.applyPresentation(shape, 'line', element);
    context.rejectUnexpectedChildren(element);
    return shape;
  }
}
