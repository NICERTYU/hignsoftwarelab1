import type { Document } from '../../../src/kernel/domain/Document.ts';
import type { Shape } from '../../../src/kernel/domain/Shape.ts';
import type {
  AttributeApplyResult,
  AttributeHandler,
} from '../../../src/kernel/extensions/AttributeHandler.ts';
import { BoxShape } from './BoxShape.ts';

/**
 * `AttributeHandler` propagating `set <boxId> fill <color>` to the internal
 * rectangle subpart `<boxId>-rect` through `BoxShape.setBoxFill()`.
 */
export class BoxFillAttributeHandler implements AttributeHandler {
  readonly name = 'box-fill';
  readonly priority = 10;

  handles(shape: Shape, attr: string, _document: Document): boolean {
    return shape instanceof BoxShape && attr === 'fill';
  }

  read(shape: Shape, _attr: string, _document: Document): string | undefined {
    return (shape as BoxShape).readBoxFill();
  }

  apply(
    shape: Shape,
    _attr: string,
    value: string,
    _document: Document,
  ): AttributeApplyResult {
    const box = shape as BoxShape;
    const previousValue = box.readBoxFill();
    box.setBoxFill(value);
    return { previousValue };
  }
}
