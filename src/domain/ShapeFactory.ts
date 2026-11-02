import { CommandError } from './CommandError.ts';
import type { Shape } from './Shape.ts';

/**
 * A registered shape type. Each concrete shape class exposes this contract on
 * its static side (`typeId`, `minimumArgumentCount`, `create`), so registering
 * a new type is a one-liner and the plugin phase can add types without touching
 * the kernel (Strategy/registry extension point).
 */
export interface ShapeTypeCreator {
  /** SVG type name as typed by the user, e.g. `rect`. */
  readonly typeId: string;
  /** Minimum positional params, used to disambiguate the trailing `in <id>` clause. */
  readonly minimumArgumentCount: number;
  /** Validates the params and creates a detached shape. */
  create(id: string, args: readonly string[]): Shape;
}

/** A freshly created shape plus the optional `in <containerId>` clause. */
export interface ParsedShape {
  readonly shape: Shape;
  readonly inContainerId: string | null;
}

/**
 * Type-name -> shape-class dispatch. This is one of the two allowed name
 * dispatches in the code base (the other is the CLI command dispatcher).
 *
 * STUB: the shape phase fills in the real implementation.
 */
export class ShapeFactory {
  readonly #creators = new Map<string, ShapeTypeCreator>();

  constructor(creators: readonly ShapeTypeCreator[] = []) {
    for (const creator of creators) {
      this.register(creator);
    }
  }

  static builtin(): ShapeFactory {
    throw new CommandError('shape factory not implemented');
  }

  register(creator: ShapeTypeCreator): void {
    this.#creators.set(creator.typeId, creator);
  }

  hasType(type: string): boolean {
    return this.#creators.has(type);
  }

  create(_type: string, _id: string, _args: readonly string[]): ParsedShape {
    throw new CommandError('shape factory not implemented');
  }
}
