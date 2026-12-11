import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { CircleProvider } from './CircleProvider.ts';
import { EllipseProvider } from './EllipseProvider.ts';
import { GroupProvider } from './GroupProvider.ts';
import { LineProvider } from './LineProvider.ts';
import { RectProvider } from './RectProvider.ts';
import { TextShapeProvider } from './TextShapeProvider.ts';

/** Registers the six Phase 1 built-in shapes through the `ShapeProvider` extension point. */
export class BuiltinShapesPlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/builtin-shapes',
    contributes: {
      shapes: ['rect', 'circle', 'ellipse', 'line', 'text', 'g'],
    },
  };

  readonly name = BuiltinShapesPlugin.MANIFEST.name;

  activate(context: PluginContext): void {
    context.registerShapeProvider(new RectProvider());
    context.registerShapeProvider(new CircleProvider());
    context.registerShapeProvider(new EllipseProvider());
    context.registerShapeProvider(new LineProvider());
    context.registerShapeProvider(new TextShapeProvider());
    context.registerShapeProvider(new GroupProvider());
  }
}
