import type { Document } from '../domain/Document.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/** `delete <id>` — removes a shape (a container removes its whole subtree). */
export class DeleteCommand extends EditCommand {
  readonly #id: string;

  constructor(id: string) {
    super();
    this.#id = id;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    const parent = shape.parent;
    const parentLabel = parent === null ? 'svg' : parent.label;
    document.detach(shape);
    return {
      message: `${shape.label} deleted`,
      undoMessage: `${shape.label} restored into ${parentLabel}`,
    };
  }
}
