import { DirCommandPlugin } from '../../plugins/command-dir/src/DirCommandPlugin.ts';
import { StatsCommandPlugin } from '../../plugins/command-stats/src/StatsCommandPlugin.ts';
import { BoxShapePlugin } from '../../plugins/shape-box/src/BoxShapePlugin.ts';
import { TreeStarPlugin } from '../../plugins/tree-star/src/TreeStarPlugin.ts';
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
    registrar.registerPlugin(new StatsCommandPlugin(), StatsCommandPlugin.MANIFEST);
    registrar.registerPlugin(new DirCommandPlugin(), DirCommandPlugin.MANIFEST);
    registrar.registerPlugin(new BoxShapePlugin(), BoxShapePlugin.MANIFEST);
    registrar.registerPlugin(new TreeStarPlugin(), TreeStarPlugin.MANIFEST);
  }
}
