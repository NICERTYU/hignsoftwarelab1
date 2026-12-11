import { AttributeHandlerRegistry } from './AttributeHandlerRegistry.ts';
import { CommandRegistry } from './CommandRegistry.ts';
import { DocumentEventBus } from './DocumentEventBus.ts';
import { ShapeFactory } from './ShapeFactory.ts';
import { TreeDecoratorRegistry } from './TreeDecoratorRegistry.ts';

/**
 * Aggregates the four extension point registries and lifecycle event bus owned
 * by a single microkernel instance (zero module-level global state).
 */
export class KernelRegistries {
  readonly shapeFactory = new ShapeFactory();
  readonly commands = new CommandRegistry();
  readonly treeDecorators = new TreeDecoratorRegistry();
  readonly attributeHandlers = new AttributeHandlerRegistry();
  readonly eventBus = new DocumentEventBus();
}
