import { PluginContractError } from '../extensions/PluginContractError.ts';
import type { TreeDecorator } from '../extensions/TreeDecorator.ts';

interface OrderedDecorator {
  readonly decorator: TreeDecorator;
  readonly order: number;
}

const DEFAULT_PRIORITY = 50;

/**
 * Registry of `TreeDecorator` extensions (Extension Point 3).
 *
 * Returns decorators sorted deterministically by ascending `priority` (default
 * 50), breaking ties by registration order (ADR-003).
 */
export class TreeDecoratorRegistry {
  readonly #byName = new Map<string, OrderedDecorator>();
  #nextOrder = 0;

  static validateDecorator(decorator: TreeDecorator): void {
    if (typeof decorator !== 'object' || decorator === null) {
      throw new PluginContractError('TreeDecorator must be an object');
    }
    if (typeof decorator.name !== 'string' || decorator.name.trim().length === 0) {
      throw new PluginContractError('TreeDecorator.name must be a non-empty string');
    }
    if (decorator.priority !== undefined && !Number.isFinite(decorator.priority)) {
      throw new PluginContractError(
        `TreeDecorator "${decorator.name}" priority must be a finite number`,
      );
    }
    if (typeof decorator.decorate !== 'function') {
      throw new PluginContractError(
        `TreeDecorator "${decorator.name}" must implement decorate(context)`,
      );
    }
  }

  register(decorator: TreeDecorator): void {
    TreeDecoratorRegistry.validateDecorator(decorator);
    if (this.#byName.has(decorator.name)) {
      throw new PluginContractError(`duplicate tree decorator: ${decorator.name}`);
    }
    this.#byName.set(decorator.name, { decorator, order: this.#nextOrder });
    this.#nextOrder += 1;
  }

  has(name: string): boolean {
    return this.#byName.has(name);
  }

  list(): readonly TreeDecorator[] {
    return [...this.#byName.values()]
      .sort((a, b) => {
        const pa = a.decorator.priority ?? DEFAULT_PRIORITY;
        const pb = b.decorator.priority ?? DEFAULT_PRIORITY;
        return pa !== pb ? pa - pb : a.order - b.order;
      })
      .map((entry) => entry.decorator);
  }
}
