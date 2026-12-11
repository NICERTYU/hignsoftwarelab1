import { BuiltinCommandsPlugin } from '../../plugins/builtin-commands/src/BuiltinCommandsPlugin.ts';
import { BuiltinShapesPlugin } from '../../plugins/builtin-shapes/src/BuiltinShapesPlugin.ts';
import type { PluginRegistrar } from './PluginRegistrar.ts';

/**
 * Registers the Phase 1 built-in shapes and built-in commands through the same
 * extension registration & manifest validation pipeline used by external plugins.
 */
export class BuiltinAssembly {
  static registerBuiltins(registrar: PluginRegistrar): void {
    registrar.registerPlugin(new BuiltinShapesPlugin(), BuiltinShapesPlugin.MANIFEST);
    registrar.registerPlugin(new BuiltinCommandsPlugin(), BuiltinCommandsPlugin.MANIFEST);
  }
}
