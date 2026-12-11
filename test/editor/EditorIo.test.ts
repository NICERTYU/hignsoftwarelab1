import { Editor } from '../../src/kernel/editor/Editor.ts';
import { createBuiltinShapeFactory } from '../support/builtinTestRegistries.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument } from '../support/fixtures.ts';
import {
  InMemoryFileGateway,
  StubSvgParser,
  StubSvgWriter,
} from '../support/fakes.ts';

const NO_DOCUMENT = "no document. use 'init' or 'read' first";
const LOCKED = 'undo not allowed after io command';

interface EditorFixture {
  readonly editor: Editor;
  readonly gateway: InMemoryFileGateway;
  readonly parser: StubSvgParser;
  readonly writer: StubSvgWriter;
}

function makeFixture(): EditorFixture {
  const gateway = new InMemoryFileGateway();
  const parser = new StubSvgParser();
  const writer = new StubSvgWriter();
  const editor = new Editor({
    shapeFactory: createBuiltinShapeFactory(),
    svgParser: parser,
    svgWriter: writer,
    fileGateway: gateway,
  });
  return { editor, gateway, parser, writer };
}

test('Editor.read prints warnings first, then the read summary, and loads the document', () => {
  const { editor, gateway, parser } = makeFixture();
  const parsedDocument = createDocument(400, 300);
  addShape(parsedDocument, 'rect', 'rect1', ['0', '0', '400', '300']);
  addShape(parsedDocument, 'circle', 'c1', ['50', '50', '10']);
  gateway.files.set('other.svg', '<svg></svg>');
  parser.willParse('other.svg', parsedDocument, ['assigned id rect1 to unnamed <rect>']);

  assertEquals(
    editor.read('other.svg'),
    'warning: assigned id rect1 to unnamed <rect>\nread other.svg (2 elements)',
  );
  assertEquals(parser.inputs[0], '<svg></svg>');
  assertEquals(editor.requireDocument(), parsedDocument);
  assertEquals(editor.requireDocument().sourcePath, 'other.svg');
  assertEquals(childIds(editor.requireDocument().root), ['rect1', 'c1']);
  // A freshly loaded document always starts with an empty, locked history.
  assertThrows(() => editor.undo(), LOCKED);
});

test('Editor.read prints only the summary when the parser has no warnings', () => {
  const { editor, gateway, parser } = makeFixture();
  const parsedDocument = createDocument(400, 300);
  addShape(parsedDocument, 'rect', 'r1', ['0', '0', '10', '10']);
  gateway.files.set('clean.svg', '<svg></svg>');
  parser.willParse('clean.svg', parsedDocument);

  assertEquals(editor.read('clean.svg'), 'read clean.svg (1 elements)');
});

test('Editor.read maps file failures and keeps the previous document', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  const before = editor.requireDocument();

  assertThrows(() => editor.read('missing.svg'), 'cannot read file: missing.svg');
  assertEquals(editor.requireDocument(), before);
  assertEquals(editor.requireDocument().width, 800);
});

test('Editor.read keeps the previous document and history when parsing fails', () => {
  const { editor, gateway, parser } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['10', '20', '100', '50']);

  gateway.files.set('bad.svg', '<html/>');
  parser.willFail('bad.svg', 'invalid svg: root element is <html>, expected <svg>');

  assertThrows(() => editor.read('bad.svg'), 'invalid svg: root element is <html>, expected <svg>');
  assertEquals(childIds(editor.requireDocument().root), ['r1']);
  // The history was neither cleared nor locked by the failed read.
  assertEquals(editor.undo(), 'rect#r1 removed');
});

test('Editor.read replaces an existing document and clears its history', () => {
  const { editor, gateway, parser } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'old', ['0', '0', '10', '10']);

  const parsedDocument = createDocument(200, 100);
  addShape(parsedDocument, 'circle', 'fresh', ['1', '2', '3']);
  gateway.files.set('new.svg', '<svg/>');
  parser.willParse('new.svg', parsedDocument);

  assertEquals(editor.read('new.svg'), 'read new.svg (1 elements)');
  assertEquals(editor.requireDocument().countElements(), 1);
  assertEquals(editor.requireDocument().has('old'), false);
  assertThrows(() => editor.undo(), LOCKED);
});

test('Editor.save serialises the document and locks undo', () => {
  const { editor, gateway, writer } = makeFixture();
  editor.init(800, 600);
  editor.createShape('g', 'g1', []);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10', 'in', 'g1']);

  assertEquals(editor.save('out.svg'), 'saved to out.svg (2 elements)');
  assertEquals(gateway.files.get('out.svg'), '<svg elements="2" width="800" height="600"/>');
  assertEquals(writer.documents.length, 1);
  assertThrows(() => editor.undo(), LOCKED);
});

test('Editor.save without a file needs a source path from read', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  assertThrows(() => editor.save(), "no file path: use 'save <file.svg>'");

  // An explicit save does not become the default source path; only read sets it.
  editor.save('explicit.svg');
  assertThrows(() => editor.save(), "no file path: use 'save <file.svg>'");
});

test('Editor.save with no argument writes to the path remembered by read', () => {
  const { editor, gateway, parser } = makeFixture();
  const parsedDocument = createDocument(400, 300);
  addShape(parsedDocument, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(parsedDocument, 'circle', 'c1', ['1', '2', '3']);
  gateway.files.set('read-path.svg', '<svg/>');
  parser.willParse('read-path.svg', parsedDocument);

  editor.read('read-path.svg');
  assertEquals(editor.save(), 'saved to read-path.svg (2 elements)');
  assertEquals(gateway.writes, ['read-path.svg']);

  // `save <file>` writes the copy but keeps the read path for later bare saves.
  assertEquals(editor.save('copy.svg'), 'saved to copy.svg (2 elements)');
  assertEquals(editor.save(), 'saved to read-path.svg (2 elements)');
  assertEquals(gateway.writes, ['read-path.svg', 'copy.svg', 'read-path.svg']);
});

test('Editor.save maps write failures, and a failed save does not lock undo', () => {
  const { editor, gateway } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10']);
  gateway.unwritable.add('forbidden.svg');

  assertThrows(() => editor.save('forbidden.svg'), 'cannot write file: forbidden.svg');
  assertEquals(editor.undo(), 'rect#r1 removed');
});

test('Editor.canvas displays the size, resizes with arguments and treats a resize as a history boundary', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  assertEquals(editor.canvas(), 'canvas 800x600');

  editor.createShape('rect', 'r1', ['0', '0', '10', '10']);
  assertEquals(editor.canvas(), 'canvas 800x600'); // display only: no lock
  assertEquals(editor.undo(), 'rect#r1 removed'); // proves it stayed unlocked

  assertEquals(editor.canvas(400), 'canvas resized to 400x600');
  assertEquals(editor.requireDocument().width, 400);
  assertEquals(editor.requireDocument().height, 600);
  assertThrows(() => editor.undo(), LOCKED);
  assertEquals(editor.canvas(), 'canvas 400x600'); // still locked, display does not unlock
  assertThrows(() => editor.redo(), 'redo not allowed after io command');

  assertEquals(editor.canvas(500, 250), 'canvas resized to 500x250');
  assertEquals(editor.requireDocument().width, 500);
  assertEquals(editor.requireDocument().height, 250);
});

test('Editor.canvas resize clears pre-resize undo units so undo never restores the old size', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10']);

  assertEquals(editor.canvas(1024, 768), 'canvas resized to 1024x768');
  // A bare undo right after the io command is still forbidden.
  assertThrows(() => editor.undo(), LOCKED);

  // The post-resize edit is the only undo unit; the create of r1 is gone.
  editor.createShape('rect', 'r2', ['0', '0', '10', '10']);
  assertEquals(editor.undo(), 'rect#r2 removed');
  assertThrows(() => editor.undo(), 'nothing to undo');

  // The canvas size survived both the undo and the failed second undo.
  assertEquals(editor.requireDocument().width, 1024);
  assertEquals(editor.requireDocument().height, 768);
  assertEquals(editor.requireDocument().countElements(), 1);
  assertEquals(editor.requireDocument().require('r1').parent?.label, 'svg');
});

test('Editor.canvas rejects invalid sizes without mutating the canvas or locking undo', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10']);

  assertThrows(() => editor.canvas(0), 'invalid canvas size');
  assertThrows(() => editor.canvas(400, -1), 'invalid canvas size');
  assertEquals(editor.requireDocument().width, 800);
  assertEquals(editor.requireDocument().height, 600);
  assertEquals(editor.undo(), 'rect#r1 removed');
});

test('Editor.init resets the document and the history', () => {
  const { editor } = makeFixture();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10']);

  assertEquals(editor.init(100, 100), 'canvas 100x100 created');
  assertEquals(editor.requireDocument().countElements(), 0);
  assertThrows(() => editor.undo(), LOCKED);

  editor.createShape('rect', 'r2', ['0', '0', '10', '10']);
  assertEquals(editor.undo(), 'rect#r2 removed');
});

test('Editor.save requires a document', () => {
  const { editor } = makeFixture();
  assertThrows(() => editor.save('a.svg'), NO_DOCUMENT);
  assertThrows(() => editor.canvas(), NO_DOCUMENT);
});
