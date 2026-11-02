import { CommandError } from '../domain/CommandError.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `addto <gid> <id>` — moves an existing shape into a container as its last child.
 *
 * Moving a shape that is already a child of the target container is allowed
 * (idempotent, it is re-appended last); moving a container into itself or into
 * one of its own descendants is rejected.
 */
export class AddToCommand extends EditCommand {
  readonly #containerId: string;
  readonly #id: string;

  constructor(containerId: string, id: string) {
    super();
    this.#containerId = containerId;
    this.#id = id;
  }

  protected override apply(document: Document): CommandOutcome {
    const target = document.find(this.#containerId);
    if (target === undefined) {
      throw new CommandError(`no such container: ${this.#containerId}`);
    }
    if (!target.isContainer) {
      throw new CommandError(`not a container: ${this.#containerId}`);
    }
    const container = target as Container;
    const shape = document.require(this.#id);
    if (container === shape || AddToCommand.#isAncestor(shape, container)) {
      throw new CommandError(
        `cannot addto a container into its own descendant: ${shape.id}`,
      );
    }
    const parent = shape.parent;
    const previousParentLabel = parent === null ? 'svg' : parent.label;
    document.detach(shape);
    document.attach(shape, container);
    return {
      message: `${shape.label} added to ${container.label}`,
      undoMessage: `${shape.label} restored into ${previousParentLabel}`,
    };
  }

  static #isAncestor(ancestor: Shape, shape: Shape): boolean {
    if (!ancestor.isContainer) {
      return false;
    }
    let current = shape.parent;
    while (current !== null) {
      if (current === ancestor) {
        return true;
      }
      current = current.parent;
    }
    return false;
  }
}
