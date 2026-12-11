import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';

/**
 * Optional semantic result returned by `AttributeHandler.apply` so `SetAttributeCommand`
 * can report accurate undo/redo feedback without knowing internal subpart layout.
 */
export interface AttributeApplyResult {
  /** Previous semantic value prior to mutation (`undefined` if previously unset). */
  readonly previousValue?: string;
  /** Custom success/redo feedback line; defaults to `<label> updated: <attr>="<value>"`. */
  readonly message?: string;
  /** Custom undo feedback line; defaults to `<label> updated: <attr>="<prev>"` or `removed`. */
  readonly undoMessage?: string;
}

/**
 * Extension point 4: defines domain semantics for setting an attribute on a shape.
 *
 * Contract (ADR-001):
 * - `handles` MUST be pure and never mutate the document.
 * - `apply` runs inside `SetAttributeCommand`'s single Memento transaction:
 *   multi-subpart mutations form one atomic undo/redo unit, and throwing after
 *   partial modification rolls back the whole document and leaves undo/redo
 *   stacks untouched without falling through to default attribute handling.
 * - When multiple handlers return `true` from `handles`, the unique highest
 *   `priority` handler executes; an equal-priority tie is rejected as a conflict.
 */
export interface AttributeHandler {
  /** Stable registration name declared in `contributes.attributes`. */
  readonly name: string;
  /** Selection priority when multiple handlers match (higher wins; default `0`). */
  readonly priority?: number;
  /** Pure predicate deciding whether this handler owns `(shape, attr)`. */
  handles(shape: Shape, attr: string, document: Document): boolean;
  /** Executes the domain-semantic modification using public shape/document APIs. */
  apply(shape: Shape, attr: string, value: string, document: Document): AttributeApplyResult | void;
  /** Optional pure reader for capturing the previous semantic value prior to `apply`. */
  read?(shape: Shape, attr: string, document: Document): string | undefined;
}
