import type { ShapeFactory } from '../domain/ShapeFactory.ts';
import type { FileGateway } from '../io/FileGateway.ts';
import type { SvgParserPort } from '../io/SvgParserPort.ts';
import type { SvgWriterPort } from '../io/SvgWriterPort.ts';

/** Collaborators injected into the editor by the composition root (`src/main.ts`). */
export interface EditorDependencies {
  readonly shapeFactory: ShapeFactory;
  readonly svgParser: SvgParserPort;
  readonly svgWriter: SvgWriterPort;
  readonly fileGateway: FileGateway;
}
