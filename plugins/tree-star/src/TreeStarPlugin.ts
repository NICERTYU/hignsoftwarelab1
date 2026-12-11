import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { ModifiedStarDecorator } from './ModifiedStarDecorator.ts';

/**
 * Plugin registering the stateful `modified-star` `TreeDecorator` and
 * subscribing its instance to the kernel's document lifecycle event stream.
 */
export class TreeStarPlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/plugin-tree-star',
    contributes: {
      decorators: ['modified-star'],
    },
  };

  readonly name = TreeStarPlugin.MANIFEST.name;

  activate(context: PluginContext): void {
    const decorator = new ModifiedStarDecorator();
    context.registerTreeDecorator(decorator);
    context.onDocumentEvent((event) => {
      decorator.handleDocumentEvent(event);
    });
  }
}
