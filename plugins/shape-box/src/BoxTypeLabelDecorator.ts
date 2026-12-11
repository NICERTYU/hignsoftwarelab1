import type {
  TreeDecorator,
  TreeNodeContext,
} from '../../../src/kernel/extensions/TreeDecorator.ts';
import { BoxShape } from './BoxShape.ts';

/**
 * `TreeDecorator` appending `(box)` to `box` container lines in `tree`.
 *
 * Uses priority `10` so structural type labels appear before status markers
 * such as `modified-star` (priority `100`), producing `g#n1 (box) *` (ADR-003).
 */
export class BoxTypeLabelDecorator implements TreeDecorator {
  readonly name = 'box-type-label';
  readonly priority = 10;

  decorate(context: TreeNodeContext): string | null {
    if (!context.isRoot && context.shape.shapeKind === BoxShape.KIND) {
      return '(box)';
    }
    return null;
  }
}
