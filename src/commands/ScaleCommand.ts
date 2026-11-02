import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `scale <id> <factor>` — multiplies every numeric geometry attribute.
 *
 * Containers recurse into their descendants through the Composite
 * `scaleGeometry` implementation, so this class never inspects shapes.
 */
export class ScaleCommand extends EditCommand {
  readonly #id: string;
  readonly #factor: number;

  constructor(id: string, factor: number) {
    super();
    this.#id = id;
    this.#factor = factor;
  }

  protected override apply(document: Document): CommandOutcome {
    if (!Number.isFinite(this.#factor) || this.#factor <= 0) {
      throw new CommandError('scale factor must be positive');
    }
    const shape = document.require(this.#id);
    shape.scaleGeometry(this.#factor);
    return {
      message: `${shape.label} scaled by ${NumberFormat.format(this.#factor)}`,
      undoMessage: `${shape.label} scaled back by ${NumberFormat.format(1 / this.#factor)}`,
    };
  }
}
