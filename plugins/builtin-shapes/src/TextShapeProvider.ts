import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { TextShape } from './TextShape.ts';

/** `ShapeProvider` for `<text>` elements. */
export class TextShapeProvider implements ShapeProvider {
  readonly typeId = TextShape.typeId;
  readonly svgTag = 'text';
  readonly minimumArgumentCount = TextShape.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): TextShape {
    return TextShape.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): TextShape {
    const x = context.parseNumber(context.requireAttribute(element, 'x', 'text'), 'text');
    const y = context.parseNumber(context.requireAttribute(element, 'y', 'text'), 'text');
    const shape = new TextShape(id, x, y, element.text.trim());
    context.applyPresentation(shape, 'text', element);
    context.rejectUnexpectedChildren(element);
    return shape;
  }
}
