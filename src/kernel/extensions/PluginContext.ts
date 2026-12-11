import type { AttributeHandler } from './AttributeHandler.ts';
import type { Command } from './Command.ts';
import type { DocumentLifecycleListener } from './DocumentLifecycleEvent.ts';
import type { ShapeProvider } from './ShapeProvider.ts';
import type { TreeDecorator } from './TreeDecorator.ts';

/**
 * Public registration facade passed to `Plugin.activate(context, options)`.
 *
 * Plugins register extensions strictly through this interface so both code
 * assembly (Mode A) and config assembly (Mode B) share identical staging,
 * contract validation, duplicate detection, manifest verification and rollback.
 */
export interface PluginContext {
  registerShapeProvider(provider: ShapeProvider): void;
  registerCommand(command: Command): void;
  registerTreeDecorator(decorator: TreeDecorator): void;
  registerAttributeHandler(handler: AttributeHandler): void;
  onDocumentEvent(listener: DocumentLifecycleListener): () => void;
}
