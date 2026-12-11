import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';

/** Read-only context for one line rendered by `TreeFormatter`. */
export interface TreeNodeContext {
  readonly document: Document;
  /** For the document root line, this is `document.root` (`Canvas`). */
  readonly shape: Shape;
  readonly isRoot: boolean;
}

/**
 * Extension point 3: appends trailing annotation tag(s) to lines in `tree`.
 *
 * Returning `null`, `undefined`, or an empty/whitespace string adds nothing.
 */
export interface TreeDecorator {
  /** Stable registration name declared in `contributes.decorators`. */
  readonly name: string;
  /**
   * Ordering weight when multiple decorators annotate the same line.
   * Lower numbers appear earlier; default is `50`, ties follow registration order.
   */
  readonly priority?: number;
  /** Computes an optional trailing tag for one rendered node line. */
  decorate(context: TreeNodeContext): string | null | undefined;
}
