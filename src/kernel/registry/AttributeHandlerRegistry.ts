import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import type { AttributeHandler } from '../extensions/AttributeHandler.ts';
import { PluginContractError } from '../extensions/PluginContractError.ts';

/**
 * Registry and conflict resolver for `AttributeHandler` extensions (Extension Point 4).
 *
 * Resolution rule (ADR-001):
 * - 0 matching handlers -> returns `null` (caller falls back to default whitelist).
 * - 1 matching handler -> returns that handler.
 * - >1 matching handlers -> selects the unique handler with highest `priority`
 *   (default `0`); if multiple handlers tie at the highest priority, throws
 *   `CommandError` rather than silently overwriting.
 */
export class AttributeHandlerRegistry {
  readonly #byName = new Map<string, AttributeHandler>();

  static validateHandler(handler: AttributeHandler): void {
    if (typeof handler !== 'object' || handler === null) {
      throw new PluginContractError('AttributeHandler must be an object');
    }
    if (typeof handler.name !== 'string' || handler.name.trim().length === 0) {
      throw new PluginContractError('AttributeHandler.name must be a non-empty string');
    }
    if (handler.priority !== undefined && !Number.isFinite(handler.priority)) {
      throw new PluginContractError(
        `AttributeHandler "${handler.name}" priority must be a finite number`,
      );
    }
    if (typeof handler.handles !== 'function') {
      throw new PluginContractError(
        `AttributeHandler "${handler.name}" must implement handles(shape, attr, document)`,
      );
    }
    if (typeof handler.apply !== 'function') {
      throw new PluginContractError(
        `AttributeHandler "${handler.name}" must implement apply(shape, attr, value, document)`,
      );
    }
    if (handler.read !== undefined && typeof handler.read !== 'function') {
      throw new PluginContractError(
        `AttributeHandler "${handler.name}" read must be a function when provided`,
      );
    }
  }

  register(handler: AttributeHandler): void {
    AttributeHandlerRegistry.validateHandler(handler);
    if (this.#byName.has(handler.name)) {
      throw new PluginContractError(`duplicate attribute handler: ${handler.name}`);
    }
    this.#byName.set(handler.name, handler);
  }

  has(name: string): boolean {
    return this.#byName.has(name);
  }

  list(): readonly AttributeHandler[] {
    return [...this.#byName.values()];
  }

  /** Resolves the single authoritative handler for `(shape, attr)`, or `null` if none match. */
  resolve(shape: Shape, attr: string, document: Document): AttributeHandler | null {
    const matched: AttributeHandler[] = [];
    for (const handler of this.#byName.values()) {
      if (handler.handles(shape, attr, document)) {
        matched.push(handler);
      }
    }
    if (matched.length === 0) {
      return null;
    }
    if (matched.length === 1) {
      return matched[0] as AttributeHandler;
    }
    let highestPriority = Number.NEGATIVE_INFINITY;
    for (const handler of matched) {
      const priority = handler.priority ?? 0;
      if (priority > highestPriority) {
        highestPriority = priority;
      }
    }
    const winners = matched.filter((handler) => (handler.priority ?? 0) === highestPriority);
    if (winners.length > 1) {
      const names = winners.map((handler) => handler.name).join(', ');
      throw new CommandError(
        `conflicting attribute handlers for "${attr}" on ${shape.label}: ${names}`,
      );
    }
    return winners[0] as AttributeHandler;
  }
}
