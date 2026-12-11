import type { Document } from '../domain/Document.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/** `back <id>` — moves a shape to the front of its parent's child list. */
export class SendToBackCommand extends EditCommand {
  readonly #id: string;

  constructor(id: string) {
    super();
    this.#id = id;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    const parent = shape.parent;
    if (parent === null) {
      throw new Error(`shape ${shape.label} is not attached to the document`);
    }
    document.reorder(shape, 0);
    return {
      message: `${shape.label} moved to back`,
      undoMessage: `${shape.label} z-order restored`,
    };
  }
}
