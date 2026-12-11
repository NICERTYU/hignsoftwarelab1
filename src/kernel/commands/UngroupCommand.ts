import { CommandError } from '../domain/CommandError.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `ungroup <gid>` — dissolves a container, promoting its children in place.
 *
 * Refuses composite plugin containers polymorphically via `container.canUngroup()`
 * (`cannot ungroup composite shape: <id>`), and refuses top-level containers.
 */
export class UngroupCommand extends EditCommand {
  readonly #id: string;

  constructor(id: string) {
    super();
    this.#id = id;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    if (!shape.isContainer) {
      throw new CommandError(`not a container: ${this.#id}`);
    }
    const container = shape as Container;
    if (!container.canUngroup()) {
      throw new CommandError(`cannot ungroup composite shape: ${this.#id}`);
    }
    const parent = container.parent;
    if (parent === null) {
      throw new Error(`shape ${container.label} is not attached to the document`);
    }
    if (parent === document.root) {
      throw new CommandError(`cannot ungroup top-level container: ${this.#id}`);
    }
    const children = [...container.children];
    const location = document.detach(container);
    for (const child of children) {
      container.removeChild(child);
    }
    children.forEach((child, offset) => {
      document.attach(child, location.parent, location.index + offset);
    });
    const childWord = children.length === 1 ? 'child' : 'children';
    return {
      message: `${container.label} ungrouped (${children.length} ${childWord} promoted)`,
      undoMessage: `${container.label} regrouped`,
    };
  }
}
