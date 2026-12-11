import { CommandError } from '../domain/CommandError.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `create <type> <id> [params…] [in <containerId>]`
 *
 * The shape (or composite subtree) is built by `ShapeFactory`; this command
 * validates target placement and attaches the whole subtree atomically through
 * `Document.attach` (checking every subtree id before mutating).
 */
export class CreateCommand extends EditCommand {
  readonly #shape: Shape;
  readonly #inContainerId: string | null;

  constructor(shape: Shape, inContainerId: string | null = null) {
    super();
    this.#shape = shape;
    this.#inContainerId = inContainerId;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = this.#shape;
    document.ensureIdAvailable(shape.id);
    let parent: Container = document.root;
    let suffix = '';
    if (this.#inContainerId !== null) {
      const container = CreateCommand.#requireContainer(document, this.#inContainerId);
      parent = container;
      suffix = ` in ${container.label}`;
    }
    document.attach(shape, parent);
    return {
      message: `${shape.label} created${suffix}`,
      undoMessage: `${shape.label} removed`,
    };
  }

  static #requireContainer(document: Document, id: string): Container {
    const shape = document.find(id);
    if (shape === undefined) {
      throw new CommandError(`no such container: ${id}`);
    }
    if (!shape.isContainer) {
      throw new CommandError(`not a container: ${id}`);
    }
    return shape as Container;
  }
}
