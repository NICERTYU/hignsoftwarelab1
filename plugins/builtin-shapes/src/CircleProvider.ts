import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { Circle } from './Circle.ts';

/** `ShapeProvider` for `<circle>` elements. */
export class CircleProvider implements ShapeProvider {
  readonly typeId = Circle.typeId;
  readonly svgTag = 'circle';
  readonly minimumArgumentCount = Circle.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): Circle {
    return Circle.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Circle {
    const cx = context.parseNumber(context.requireAttribute(element, 'cx', 'circle'), 'circle');
    const cy = context.parseNumber(context.requireAttribute(element, 'cy', 'circle'), 'circle');
    const r = context.parseNumber(context.requireAttribute(element, 'r', 'circle'), 'circle');
    const shape = new Circle(id, cx, cy, r);
    context.applyPresentation(shape, 'circle', element);
    context.rejectUnexpectedChildren(element);
    return shape;
  }
}
