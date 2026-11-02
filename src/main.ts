import { Repl } from './cli/Repl.ts';
import { ShapeFactory } from './domain/ShapeFactory.ts';
import { Editor } from './editor/Editor.ts';
import { FileSystemGateway } from './io/FileSystemGateway.ts';
import { SvgParser } from './io/SvgParser.ts';
import { SvgWriter } from './io/SvgWriter.ts';

/**
 * Composition root of the CLI: the only place that constructs concrete io
 * implementations and wires them into the editor, then hands the editor to
 * the REPL (design contract §3). `npm run cli` runs this file.
 */
const shapeFactory = ShapeFactory.builtin();
const svgParser = new SvgParser(shapeFactory);
const svgWriter = new SvgWriter();
const fileGateway = new FileSystemGateway();
const editor = new Editor({ shapeFactory, svgParser, svgWriter, fileGateway });

await new Repl(editor).run();
