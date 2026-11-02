import { Circle } from './Circle.ts';
import { CommandError } from './CommandError.ts';
import { Ellipse } from './Ellipse.ts';
import { Group } from './Group.ts';
import { Line } from './Line.ts';
import { Rect } from './Rect.ts';
import type { Shape } from './Shape.ts';
import { TextShape } from './TextShape.ts';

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

/** The six built-in kernel types, in the order used by `help`/docs. */
const BUILTIN_CREATORS: readonly ShapeTypeCreator[] = [Rect, Circle, Ellipse, Line, TextShape, Group];

/**
 * Type-name -> shape-class dispatch (one of the two allowed name dispatches in
 * the code base; the other is the CLI command dispatcher). This is the
 * extension point the plugin phase will register its own types into.
 */
export class ShapeFactory {
  readonly #creators = new Map<string, ShapeTypeCreator>();

  constructor(creators: readonly ShapeTypeCreator[] = BUILTIN_CREATORS) {
    for (const creator of creators) {
      this.register(creator);
    }
  }

  /** Factory with exactly the six built-in kernel types registered. */
  static builtin(): ShapeFactory {
    return new ShapeFactory(BUILTIN_CREATORS);
  }

  /** Registers (or replaces) one shape type. Plugin extension point. */
  register(creator: ShapeTypeCreator): void {
    this.#creators.set(creator.typeId, creator);
  }

  hasType(type: string): boolean {
    return this.#creators.has(type);
  }

  /**
   * Creates a detached shape of `type`, splitting a trailing `in <containerId>`
   * clause off `args` using the creator's `minimumArgumentCount`. The returned
   * container id is validated (and attached to) by the caller.
   */
  create(type: string, id: string, args: readonly string[]): ParsedShape {
    const creator = this.#creators.get(type);
    if (creator === undefined) {
      throw new CommandError(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    const parsed = ShapeFactory.splitInClause(creator.minimumArgumentCount, args);
    return {
      shape: creator.create(id, parsed.parameters),
      inContainerId: parsed.inContainerId,
    };
  }

  /**
   * Contract rule: the clause is present iff `args.length >= min + 2` and the
   * second-to-last token is exactly `in`. That keeps `create text t 1 2 "in"`
   * (args length 3 < min 3 + 2) from being mistaken for a clause.
   */
  private static splitInClause(
    minimumArgumentCount: number,
    args: readonly string[],
  ): { parameters: readonly string[]; inContainerId: string | null } {
    const clauseStart = args.length - 2;
    if (args.length >= minimumArgumentCount + 2 && args[clauseStart] === 'in') {
      return {
        parameters: args.slice(0, clauseStart),
        inContainerId: args[clauseStart + 1] ?? null,
      };
    }
    return { parameters: args, inContainerId: null };
  }
}
