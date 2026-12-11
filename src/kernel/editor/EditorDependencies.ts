import type { FileGateway } from '../io/FileGateway.ts';
import type { SvgParserPort } from '../io/SvgParserPort.ts';
import type { SvgWriterPort } from '../io/SvgWriterPort.ts';
import type { AttributeHandlerRegistry } from '../registry/AttributeHandlerRegistry.ts';
import type { DocumentEventBus } from '../registry/DocumentEventBus.ts';
import type { ShapeFactory } from '../registry/ShapeFactory.ts';

/** Collaborators injected into the editor by the composition root. */
export interface EditorDependencies {
  readonly shapeFactory: ShapeFactory;
  readonly svgParser: SvgParserPort;
  readonly svgWriter: SvgWriterPort;
  readonly fileGateway: FileGateway;
  readonly attributeHandlers?: AttributeHandlerRegistry;
  readonly eventBus?: DocumentEventBus;
}
