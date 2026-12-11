import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { Rect } from './Rect.ts';

/** `ShapeProvider` for `<rect>` elements. */
export class RectProvider implements ShapeProvider {
  readonly typeId = Rect.typeId;
  readonly svgTag = 'rect';
  readonly minimumArgumentCount = Rect.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): Rect {
    return Rect.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Rect {
    const x = context.parseNumber(context.requireAttribute(element, 'x', 'rect'), 'rect');
    const y = context.parseNumber(context.requireAttribute(element, 'y', 'rect'), 'rect');
    const width = context.parseNumber(context.requireAttribute(element, 'width', 'rect'), 'rect');
    const height = context.parseNumber(context.requireAttribute(element, 'height', 'rect'), 'rect');
    const shape = new Rect(id, x, y, width, height);
    context.applyPresentation(shape, 'rect', element);
    context.rejectUnexpectedChildren(element);
    return shape;
  }
}
