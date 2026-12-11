import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { BoxFillAttributeHandler } from './BoxFillAttributeHandler.ts';
import { BoxLabelAttributeHandler } from './BoxLabelAttributeHandler.ts';
import { BoxShapeProvider } from './BoxShapeProvider.ts';
import { BoxTypeLabelDecorator } from './BoxTypeLabelDecorator.ts';

/**
 * `@svgframe/plugin-shape-box`: contributes the `box` composite shape,
 * `fill`/`label` semantic attribute handlers, and `(box)` tree decorator.
 */
export class BoxShapePlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/plugin-shape-box',
    contributes: {
      shapes: ['box'],
      attributes: ['box-fill', 'box-label'],
      decorators: ['box-type-label'],
    },
  };

  readonly name = BoxShapePlugin.MANIFEST.name;

  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void {
    const defaultFill =
      typeof options?.fill === 'string' && options.fill.trim().length > 0
        ? options.fill.trim()
        : undefined;
    context.registerShapeProvider(new BoxShapeProvider(defaultFill));
    context.registerAttributeHandler(new BoxFillAttributeHandler());
    context.registerAttributeHandler(new BoxLabelAttributeHandler());
    context.registerTreeDecorator(new BoxTypeLabelDecorator());
  }
}
