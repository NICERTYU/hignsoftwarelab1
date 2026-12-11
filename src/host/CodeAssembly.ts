import { BuiltinAssembly } from './BuiltinAssembly.ts';
import type { PluginRegistrar } from './PluginRegistrar.ts';

/**
 * Code-driven plugin assembly root (Assembly Mode A).
 *
 * Adding an optional plugin in Mode A requires editing ONLY this top-level
 * composition file — never the kernel, loader, or existing plugins.
 */
export class CodeAssembly {
  static assemble(registrar: PluginRegistrar): void {
    BuiltinAssembly.registerBuiltins(registrar);
  }
}
