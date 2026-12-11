import { BuiltinAssembly } from '../../src/host/BuiltinAssembly.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import type { CommandRegistry } from '../../src/kernel/registry/CommandRegistry.ts';
import { KernelRegistries } from '../../src/kernel/registry/KernelRegistries.ts';
import type { ShapeFactory } from '../../src/kernel/registry/ShapeFactory.ts';

/** Creates fresh kernel registries preloaded with Phase 1 built-in shapes & commands. */
export function createBuiltinRegistries(): KernelRegistries {
  const registries = new KernelRegistries();
  const registrar = new PluginRegistrar(registries);
  BuiltinAssembly.registerBuiltins(registrar);
  if (registrar.errors.length > 0) {
    throw new Error(`failed to register builtins: ${registrar.errors.join('; ')}`);
  }
  return registries;
}

/** Creates a fresh `ShapeFactory` with the six Phase 1 built-in shape providers registered. */
export function createBuiltinShapeFactory(): ShapeFactory {
  return createBuiltinRegistries().shapeFactory;
}

/** Creates a fresh `CommandRegistry` with the 19 Phase 1 built-in commands registered. */
export function createBuiltinCommandRegistry(): CommandRegistry {
  return createBuiltinRegistries().commands;
}
