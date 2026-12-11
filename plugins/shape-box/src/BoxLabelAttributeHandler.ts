import type { Document } from '../../../src/kernel/domain/Document.ts';
import type { Shape } from '../../../src/kernel/domain/Shape.ts';
import type {
  AttributeApplyResult,
  AttributeHandler,
} from '../../../src/kernel/extensions/AttributeHandler.ts';
import { BoxShape } from './BoxShape.ts';

/**
 * `AttributeHandler` mapping the domain-specific `label` attribute on a `box`
 * to its internal `<text>` subpart `<boxId>-label` via `BoxShape.setBoxLabel()`.
 */
export class BoxLabelAttributeHandler implements AttributeHandler {
  readonly name = 'box-label';
  readonly priority = 10;

  handles(shape: Shape, attr: string, _document: Document): boolean {
    return shape instanceof BoxShape && attr === 'label';
  }

  read(shape: Shape, _attr: string, _document: Document): string | undefined {
    return (shape as BoxShape).readBoxLabel();
  }

  apply(
    shape: Shape,
    _attr: string,
    value: string,
    _document: Document,
  ): AttributeApplyResult {
    const box = shape as BoxShape;
    const previousValue = box.readBoxLabel();
    box.setBoxLabel(value);
    return { previousValue };
  }
}
