import { CommandError } from '../domain/CommandError.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import type { ShapeCreateContext } from '../extensions/ShapeProvider.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `group <newGid> <id1> <id2>…` — collects existing shapes into a new container.
 *
 * Creates the container through `ShapeCreateContext` (`'g'`) instead of
 * importing concrete `Group`, keeping the kernel decoupled from shape plugins.
 */
export class GroupCommand extends EditCommand {
  readonly #newId: string;
  readonly #ids: readonly string[];
  readonly #shapeCreator: ShapeCreateContext;

  constructor(newId: string, ids: readonly string[], shapeCreator: ShapeCreateContext) {
    super();
    this.#newId = newId;
    this.#ids = [...ids];
    this.#shapeCreator = shapeCreator;
  }

  protected override apply(document: Document): CommandOutcome {
    const ids = this.#ids;
    if (ids.length === 0) {
      throw new CommandError('usage: group <newId> <id1> <id2>…');
    }
    document.ensureIdAvailable(this.#newId);
    const shapes: Shape[] = [];
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) {
        throw new CommandError(`duplicate id in group: ${id}`);
      }
      seen.add(id);
      shapes.push(document.require(id));
    }
    for (const candidate of shapes) {
      if (!candidate.isContainer) {
        continue;
      }
      for (const other of shapes) {
        if (other !== candidate && GroupCommand.#isAncestor(candidate, other)) {
          throw new CommandError(
            `cannot group a container into its own descendant: ${candidate.id}`,
          );
        }
      }
    }
    const created = this.#shapeCreator.createShape('g', this.#newId, []);
    if (!created.isContainer) {
      throw new CommandError(`not a container: ${this.#newId}`);
    }
    const group = created as Container;
    document.attach(group, document.root);
    for (const shape of shapes) {
      document.detach(shape);
      document.attach(shape, group);
    }
    const childWord = shapes.length === 1 ? 'child' : 'children';
    return {
      message: `${group.label} created with ${shapes.length} ${childWord}`,
      undoMessage: `${group.label} grouping undone`,
    };
  }

  static #isAncestor(ancestor: Shape, shape: Shape): boolean {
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
