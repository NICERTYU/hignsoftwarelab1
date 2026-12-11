import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { StatsCommand } from './StatsCommand.ts';

/** Plugin registering the `stats` command through the `Command` extension point. */
export class StatsCommandPlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/plugin-command-stats',
    contributes: {
      commands: ['stats'],
    },
  };

  readonly name = StatsCommandPlugin.MANIFEST.name;

  activate(context: PluginContext): void {
    context.registerCommand(new StatsCommand());
  }
}
