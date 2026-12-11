import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { Ellipse } from './Ellipse.ts';

/** `ShapeProvider` for `<ellipse>` elements. */
export class EllipseProvider implements ShapeProvider {
  readonly typeId = Ellipse.typeId;
  readonly svgTag = 'ellipse';
  readonly minimumArgumentCount = Ellipse.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): Ellipse {
    return Ellipse.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Ellipse {
    const cx = context.parseNumber(context.requireAttribute(element, 'cx', 'ellipse'), 'ellipse');
    const cy = context.parseNumber(context.requireAttribute(element, 'cy', 'ellipse'), 'ellipse');
    const rx = context.parseNumber(context.requireAttribute(element, 'rx', 'ellipse'), 'ellipse');
    const ry = context.parseNumber(context.requireAttribute(element, 'ry', 'ellipse'), 'ellipse');
    const shape = new Ellipse(id, cx, cy, rx, ry);
    context.applyPresentation(shape, 'ellipse', element);
    context.rejectUnexpectedChildren(element);
    return shape;
  }
}
