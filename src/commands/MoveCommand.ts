import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Shape } from '../domain/Shape.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/** A position probed from the shape's own attribute whitelist, already formatted. */
interface ShapePosition {
  readonly x: string;
  readonly y: string;
}

/**
 * `move <id> <dx> <dy>` — incremental translation.
 *
 * The command stays type-agnostic: leaves report the point they moved to
 * (their `x`/`y`, `cx`/`cy` or `x1`/`y1` attributes), containers report the
 * delta. Attribute probing goes through the polymorphic
 * `Shape.readAttribute`, so no concrete shape class or type name is needed.
 */
export class MoveCommand extends EditCommand {
  readonly #id: string;
  readonly #dx: number;
  readonly #dy: number;

  constructor(id: string, dx: number, dy: number) {
    super();
    this.#id = id;
    this.#dx = dx;
    this.#dy = dy;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    const label = shape.label;
    if (shape.isContainer) {
      shape.translate(this.#dx, this.#dy);
      return {
        message: `${label} moved by (${NumberFormat.format(this.#dx)},${NumberFormat.format(this.#dy)})`,
        undoMessage: `${label} moved back by (${NumberFormat.format(-this.#dx)},${NumberFormat.format(-this.#dy)})`,
      };
    }
    const before = MoveCommand.#positionOf(shape);
    shape.translate(this.#dx, this.#dy);
    const after = MoveCommand.#positionOf(shape);
    if (before === null || after === null) {
      throw new CommandError(`invalid shape: ${label} has no position attributes`);
    }
    return {
      message: `${label} moved to (${after.x},${after.y})`,
      undoMessage: `${label} moved back to (${before.x},${before.y})`,
    };
  }

  static #positionOf(shape: Shape): ShapePosition | null {
    const x = shape.readAttribute('x') ?? shape.readAttribute('cx') ?? shape.readAttribute('x1');
    const y = shape.readAttribute('y') ?? shape.readAttribute('cy') ?? shape.readAttribute('y1');
    if (x === undefined || y === undefined) {
      return null;
    }
    return { x, y };
  }
}
