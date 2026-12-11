import { CommandError } from '../domain/CommandError.ts';
import type { Shape } from '../domain/Shape.ts';
import { PluginContractError } from '../extensions/PluginContractError.ts';
import type { ShapeCreateContext, ShapeProvider } from '../extensions/ShapeProvider.ts';

/** A freshly created shape plus the optional `in <containerId>` clause. */
export interface ParsedShape {
  readonly shape: Shape;
  readonly inContainerId: string | null;
}

/**
 * Registry-driven shape factory (Extension Point 1).
 *
 * Depends strictly on the `ShapeProvider` interface — contains zero imports or
 * references to concrete built-in or plugin shape classes.
 */
export class ShapeFactory implements ShapeCreateContext {
  readonly #byTypeId = new Map<string, ShapeProvider>();
  readonly #bySvgKey = new Map<string, ShapeProvider>();

  constructor(providers: readonly ShapeProvider[] = []) {
    for (const provider of providers) {
      this.register(provider);
    }
  }

  /** Validates `provider` against the `ShapeProvider` contract before registration. */
  static validateProvider(provider: ShapeProvider): void {
    if (typeof provider !== 'object' || provider === null) {
      throw new PluginContractError('ShapeProvider must be an object');
    }
    if (typeof provider.typeId !== 'string' || provider.typeId.trim().length === 0) {
      throw new PluginContractError('ShapeProvider.typeId must be a non-empty string');
    }
    if (typeof provider.svgTag !== 'string' || provider.svgTag.trim().length === 0) {
      throw new PluginContractError(
        `ShapeProvider "${provider.typeId}" must define a non-empty svgTag`,
      );
    }
    if (
      provider.dataKind !== undefined &&
      (typeof provider.dataKind !== 'string' || provider.dataKind.trim().length === 0)
    ) {
      throw new PluginContractError(
        `ShapeProvider "${provider.typeId}" dataKind must be a non-empty string when provided`,
      );
    }
    if (
      typeof provider.minimumArgumentCount !== 'number' ||
      !Number.isInteger(provider.minimumArgumentCount) ||
      provider.minimumArgumentCount < 0
    ) {
      throw new PluginContractError(
        `ShapeProvider "${provider.typeId}" minimumArgumentCount must be a non-negative integer`,
      );
    }
    if (typeof provider.create !== 'function') {
      throw new PluginContractError(
        `ShapeProvider "${provider.typeId}" must implement create(id, args, context)`,
      );
    }
    if (typeof provider.deserialize !== 'function') {
      throw new PluginContractError(
        `ShapeProvider "${provider.typeId}" must implement deserialize(element, id, context)`,
      );
    }
  }

  /** Registers a shape provider; rejects duplicate `typeId` or duplicate `(svgTag, dataKind)`. */
  register(provider: ShapeProvider): void {
    ShapeFactory.validateProvider(provider);
    if (this.#byTypeId.has(provider.typeId)) {
      throw new PluginContractError(`duplicate shape provider: ${provider.typeId}`);
    }
    const svgKey = ShapeFactory.#svgKey(provider.svgTag, provider.dataKind);
    if (this.#bySvgKey.has(svgKey)) {
      throw new PluginContractError(`duplicate SVG mapping for ${svgKey}`);
    }
    this.#byTypeId.set(provider.typeId, provider);
    this.#bySvgKey.set(svgKey, provider);
  }

  hasType(type: string): boolean {
    return this.#byTypeId.has(type);
  }

  hasShapeType(type: string): boolean {
    return this.#byTypeId.has(type);
  }

  hasSvgMapping(svgTag: string, dataKind?: string): boolean {
    return this.#bySvgKey.has(ShapeFactory.#svgKey(svgTag, dataKind));
  }

  registeredTypes(): readonly string[] {
    return [...this.#byTypeId.keys()];
  }

  /**
   * Looks up the provider for an XML element tag and optional `data-kind`.
   * When `dataKind` is specified but no dedicated provider is registered, falls
   * back to `(svgTag, undefined)` so unknown `data-kind` degrades cleanly (e.g. `box` -> `g`).
   */
  findForSvg(svgTag: string, dataKind?: string): ShapeProvider | undefined {
    if (dataKind !== undefined && dataKind.length > 0) {
      const specific = this.#bySvgKey.get(ShapeFactory.#svgKey(svgTag, dataKind));
      if (specific !== undefined) {
        return specific;
      }
    }
    return this.#bySvgKey.get(ShapeFactory.#svgKey(svgTag, undefined));
  }

  /** Creates a detached shape without parsing an `in <containerId>` clause (`ShapeCreateContext`). */
  createShape(type: string, id: string, args: readonly string[]): Shape {
    const provider = this.#byTypeId.get(type);
    if (provider === undefined) {
      throw new CommandError(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    return provider.create(id, args, this);
  }

  /**
   * Creates a detached shape of `type`, splitting a trailing `in <containerId>`
   * clause off `args` using the provider's `minimumArgumentCount`.
   */
  create(type: string, id: string, args: readonly string[]): ParsedShape {
    const provider = this.#byTypeId.get(type);
    if (provider === undefined) {
      throw new CommandError(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    const parsed = ShapeFactory.#splitInClause(provider.minimumArgumentCount, args);
    return {
      shape: provider.create(id, parsed.parameters, this),
      inContainerId: parsed.inContainerId,
    };
  }

  static #svgKey(svgTag: string, dataKind: string | undefined): string {
    return dataKind === undefined ? svgTag : `${svgTag}::${dataKind}`;
  }

  static #splitInClause(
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
