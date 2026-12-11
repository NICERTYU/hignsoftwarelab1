import type { AttributeHandler } from '../kernel/extensions/AttributeHandler.ts';
import type { Command } from '../kernel/extensions/Command.ts';
import type { DocumentLifecycleListener } from '../kernel/extensions/DocumentLifecycleEvent.ts';
import type { Plugin } from '../kernel/extensions/Plugin.ts';
import type { PluginContext } from '../kernel/extensions/PluginContext.ts';
import { PluginContractError } from '../kernel/extensions/PluginContractError.ts';
import type {
  PluginCategory,
  PluginContributes,
  PluginManifest,
} from '../kernel/extensions/PluginManifest.ts';
import type { ShapeProvider } from '../kernel/extensions/ShapeProvider.ts';
import type { TreeDecorator } from '../kernel/extensions/TreeDecorator.ts';
import { AttributeHandlerRegistry } from '../kernel/registry/AttributeHandlerRegistry.ts';
import { CommandRegistry } from '../kernel/registry/CommandRegistry.ts';
import type { KernelRegistries } from '../kernel/registry/KernelRegistries.ts';
import { ShapeFactory } from '../kernel/registry/ShapeFactory.ts';
import { TreeDecoratorRegistry } from '../kernel/registry/TreeDecoratorRegistry.ts';
import { DuplicateRegistrationError } from './DuplicateRegistrationError.ts';

interface StagedRegistrations {
  readonly shapes: ShapeProvider[];
  readonly shapeIds: Set<string>;
  readonly svgKeys: Set<string>;
  readonly commands: Command[];
  readonly commandNames: Set<string>;
  readonly decorators: TreeDecorator[];
  readonly decoratorNames: Set<string>;
  readonly attributes: AttributeHandler[];
  readonly attributeNames: Set<string>;
  readonly listeners: Set<DocumentLifecycleListener>;
}

const CATEGORIES: readonly PluginCategory[] = ['shapes', 'commands', 'decorators', 'attributes'];

/**
 * Unified transactional registration and manifest verification pipeline shared
 * by BOTH code assembly (Mode A) and config assembly (Mode B).
 *
 * Every plugin activates against a staged `PluginContext`. Contract violations,
 * duplicate registrations, activation throws, or `contributes` mismatches abort
 * and discard every staged registration of that plugin while keeping earlier
 * successful plugins intact (ADR-004).
 */
export class PluginRegistrar {
  readonly #registries: KernelRegistries;
  readonly #onError: (line: string) => void;
  readonly #errors: string[] = [];

  constructor(registries: KernelRegistries, onError?: (line: string) => void) {
    this.#registries = registries;
    this.#onError = onError ?? (() => {});
  }

  get errors(): readonly string[] {
    return this.#errors;
  }

  reportError(line: string): void {
    this.#errors.push(line);
    this.#onError(line);
  }

  /**
   * Activates `plugin` in a transaction, verifies its `manifest.contributes`,
   * and commits all staged registrations atomically on success.
   */
  registerPlugin(
    plugin: Plugin,
    manifest: PluginManifest,
    options?: Readonly<Record<string, unknown>>,
  ): boolean {
    const staged: StagedRegistrations = {
      shapes: [],
      shapeIds: new Set<string>(),
      svgKeys: new Set<string>(),
      commands: [],
      commandNames: new Set<string>(),
      decorators: [],
      decoratorNames: new Set<string>(),
      attributes: [],
      attributeNames: new Set<string>(),
      listeners: new Set<DocumentLifecycleListener>(),
    };

    const liveUnsubs: Array<() => void> = [];
    let committed = false;

    const context: PluginContext = {
      registerShapeProvider: (provider: ShapeProvider) => {
        ShapeFactory.validateProvider(provider);
        if (
          this.#registries.shapeFactory.hasType(provider.typeId) ||
          staged.shapeIds.has(provider.typeId)
        ) {
          throw new DuplicateRegistrationError('shapes', provider.typeId);
        }
        const svgKey =
          provider.dataKind === undefined
            ? provider.svgTag
            : `${provider.svgTag}::${provider.dataKind}`;
        if (
          this.#registries.shapeFactory.hasSvgMapping(provider.svgTag, provider.dataKind) ||
          staged.svgKeys.has(svgKey)
        ) {
          throw new DuplicateRegistrationError('shapes', provider.typeId);
        }
        staged.shapeIds.add(provider.typeId);
        staged.svgKeys.add(svgKey);
        staged.shapes.push(provider);
      },

      registerCommand: (command: Command) => {
        CommandRegistry.validateCommand(command);
        if (
          this.#registries.commands.has(command.name) ||
          staged.commandNames.has(command.name)
        ) {
          throw new DuplicateRegistrationError('commands', command.name);
        }
        staged.commandNames.add(command.name);
        staged.commands.push(command);
      },

      registerTreeDecorator: (decorator: TreeDecorator) => {
        TreeDecoratorRegistry.validateDecorator(decorator);
        if (
          this.#registries.treeDecorators.has(decorator.name) ||
          staged.decoratorNames.has(decorator.name)
        ) {
          throw new DuplicateRegistrationError('decorators', decorator.name);
        }
        staged.decoratorNames.add(decorator.name);
        staged.decorators.push(decorator);
      },

      registerAttributeHandler: (handler: AttributeHandler) => {
        AttributeHandlerRegistry.validateHandler(handler);
        if (
          this.#registries.attributeHandlers.has(handler.name) ||
          staged.attributeNames.has(handler.name)
        ) {
          throw new DuplicateRegistrationError('attributes', handler.name);
        }
        staged.attributeNames.add(handler.name);
        staged.attributes.push(handler);
      },

      onDocumentEvent: (listener: DocumentLifecycleListener) => {
        if (typeof listener !== 'function') {
          throw new PluginContractError('DocumentLifecycleListener must be a function');
        }
        staged.listeners.add(listener);
        return () => {
          staged.listeners.delete(listener);
          if (committed) {
            for (const unsub of liveUnsubs) {
              unsub();
            }
          }
        };
      },
    };

    try {
      plugin.activate(context, options);
    } catch (error) {
      if (error instanceof DuplicateRegistrationError) {
        this.reportError(`error: duplicate registration: ${error.category}/${error.itemName}`);
        return false;
      }
      const reason = error instanceof Error ? error.message : String(error);
      this.reportError(`error: plugin failed to activate: ${manifest.name} (${reason})`);
      return false;
    }

    const declaredMap = PluginRegistrar.#normalizeDeclared(manifest.contributes);
    const registeredMap: Record<PluginCategory, string[]> = {
      shapes: [...staged.shapeIds].sort(),
      commands: [...staged.commandNames].sort(),
      decorators: [...staged.decoratorNames].sort(),
      attributes: [...staged.attributeNames].sort(),
    };

    if (!PluginRegistrar.#matchesContributes(declaredMap, registeredMap)) {
      const declaredDesc = PluginRegistrar.#formatSummary(declaredMap);
      const registeredDesc = PluginRegistrar.#formatSummary(registeredMap);
      this.reportError(
        `error: plugin manifest mismatch: ${manifest.name} (declared: ${declaredDesc}, registered: ${registeredDesc})`,
      );
      return false;
    }

    for (const provider of staged.shapes) {
      this.#registries.shapeFactory.register(provider);
    }
    for (const command of staged.commands) {
      this.#registries.commands.register(command);
    }
    for (const decorator of staged.decorators) {
      this.#registries.treeDecorators.register(decorator);
    }
    for (const handler of staged.attributes) {
      this.#registries.attributeHandlers.register(handler);
    }
    for (const listener of staged.listeners) {
      liveUnsubs.push(this.#registries.eventBus.subscribe(listener));
    }
    committed = true;
    return true;
  }

  static #normalizeDeclared(contributes?: PluginContributes): Record<PluginCategory, string[]> {
    return {
      shapes: [...new Set(contributes?.shapes ?? [])].sort(),
      commands: [...new Set(contributes?.commands ?? [])].sort(),
      decorators: [...new Set(contributes?.decorators ?? [])].sort(),
      attributes: [...new Set(contributes?.attributes ?? [])].sort(),
    };
  }

  static #matchesContributes(
    declared: Record<PluginCategory, string[]>,
    registered: Record<PluginCategory, string[]>,
  ): boolean {
    for (const category of CATEGORIES) {
      const a = declared[category];
      const b = registered[category];
      if (a.length !== b.length) {
        return false;
      }
      for (let i = 0; i < a.length; i += 1) {
        if (a[i] !== b[i]) {
          return false;
        }
      }
    }
    return true;
  }

  static #formatSummary(map: Record<PluginCategory, string[]>): string {
    const parts: string[] = [];
    for (const category of CATEGORIES) {
      const items = map[category];
      if (items.length > 0) {
        parts.push(`${category}:[${items.join(', ')}]`);
      }
    }
    return parts.length === 0 ? 'none' : parts.join(', ');
  }
}
