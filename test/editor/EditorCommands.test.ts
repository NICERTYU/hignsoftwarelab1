import { Editor } from '../../src/kernel/editor/Editor.ts';
import { createBuiltinShapeFactory } from '../support/builtinTestRegistries.ts';
import { assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { childIds, requireContainer } from '../support/fixtures.ts';
import {
  InMemoryFileGateway,
  StubSvgParser,
  StubSvgWriter,
} from '../support/fakes.ts';

const NO_DOCUMENT = "no document. use 'init' or 'read' first";

function makeEditor(): Editor {
  return new Editor({
    shapeFactory: createBuiltinShapeFactory(),
    svgParser: new StubSvgParser(),
    svgWriter: new StubSvgWriter(),
    fileGateway: new InMemoryFileGateway(),
  });
}

test('Editor has no document before init/read and every document command rejects that', () => {
  const editor = makeEditor();
  assertEquals(editor.getDocument(), null);
  assertThrows(() => editor.requireDocument(), NO_DOCUMENT);
  assertThrows(() => editor.save('a.svg'), NO_DOCUMENT);
  assertThrows(() => editor.canvas(), NO_DOCUMENT);
  assertThrows(() => editor.createShape('rect', 'r1', ['0', '0', '1', '1']), NO_DOCUMENT);
  assertThrows(() => editor.deleteShape('r1'), NO_DOCUMENT);
  assertThrows(() => editor.moveShape('r1', 1, 1), NO_DOCUMENT);
  assertThrows(() => editor.scaleShape('r1', 2), NO_DOCUMENT);
  assertThrows(() => editor.setAttribute('r1', 'fill', 'red'), NO_DOCUMENT);
  assertThrows(() => editor.groupShapes('g1', ['r1']), NO_DOCUMENT);
  assertThrows(() => editor.ungroupShape('g1'), NO_DOCUMENT);
  assertThrows(() => editor.addToGroup('g1', 'r1'), NO_DOCUMENT);
  assertThrows(() => editor.bringToFront('r1'), NO_DOCUMENT);
  assertThrows(() => editor.sendToBack('r1'), NO_DOCUMENT);
  assertThrows(() => editor.undo(), NO_DOCUMENT);
  assertThrows(() => editor.redo(), NO_DOCUMENT);
});

test('Editor.init creates a canvas with the default and explicit sizes', () => {
  const editor = makeEditor();
  assertEquals(editor.init(), 'canvas 800x600 created');
  assertEquals(editor.requireDocument().width, 800);
  assertEquals(editor.requireDocument().height, 600);
  assertEquals(editor.init(400, 200), 'canvas 400x200 created');
  assertEquals(editor.requireDocument().width, 400);
  assertEquals(editor.requireDocument().height, 200);
  assertThrows(() => editor.init(0, 200), 'invalid canvas size');
  assertEquals(editor.requireDocument().width, 400);
});

test('Editor.createShape reports creation messages and honours the in clause', () => {
  const editor = makeEditor();
  editor.init(800, 600);

  assertEquals(editor.createShape('rect', 'bg', ['0', '0', '800', '600', '#ffffff']), 'rect#bg created');
  assertEquals(editor.createShape('g', 'node1', []), 'g#node1 created');
  assertEquals(
    editor.createShape('rect', 'start', ['120', '100', '160', '60', '#4a90d9', 'in', 'node1']),
    'rect#start created in g#node1',
  );
  assertEquals(
    editor.createShape('text', 'start-label', ['155', '135', '开始', 'in', 'node1']),
    'text#start-label created in g#node1',
  );

  const document = editor.requireDocument();
  assertEquals(childIds(document.root), ['bg', 'node1']);
  assertEquals(childIds(requireContainer(document, 'node1')), ['start', 'start-label']);
  assertEquals(document.require('start-label').readAttribute('text'), '开始');
});

test('Editor.createShape rejects unknown types, duplicate ids and bad in targets without side effects', () => {
  const editor = makeEditor();
  editor.init(400, 300);
  editor.createShape('rect', 'r1', ['10', '20', '100', '50']);

  assertThrows(
    () => editor.createShape('box', 'b1', ['0', '0', '10', '10', 'title']),
    'unknown shape type: box (is the plugin loaded?)',
  );
  assertThrows(
    () => editor.createShape('rect', 'r1', ['0', '0', '10', '10']),
    'id already exists: r1',
  );
  assertThrows(
    () => editor.createShape('rect', 'r2', ['0', '0', '10', '10', 'in', 'node9']),
    'no such container: node9',
  );
  assertThrows(
    () => editor.createShape('rect', 'r3', ['0', '0', '10', '10', 'in', 'r1']),
    'not a container: r1',
  );
  assertThrows(
    () => editor.createShape('rect', 'r4', ['0', '0', '10']),
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]',
  );

  assertEquals(editor.requireDocument().countElements(), 1);
  // The previous edit is still the single undo unit; failed calls added nothing.
  assertEquals(editor.undo(), 'rect#r1 removed');
  assertEquals(editor.requireDocument().countElements(), 0);
});

test('Editor routes move/scale/set/delete through the history with exact undo messages', () => {
  const editor = makeEditor();
  editor.init(800, 600);
  editor.createShape('circle', 'c1', ['100', '100', '20', 'red']);
  editor.createShape('text', 'title', ['20', '40', 'My Diagram']);

  assertEquals(editor.moveShape('c1', 30, 0), 'circle#c1 moved to (130,100)');
  assertEquals(editor.undo(), 'circle#c1 moved back to (100,100)');
  assertEquals(editor.redo(), 'circle#c1 moved to (130,100)');

  assertEquals(editor.scaleShape('c1', 2), 'circle#c1 scaled by 2');
  assertEquals(editor.requireDocument().require('c1').readAttribute('r'), '40');
  assertEquals(editor.undo(), 'circle#c1 scaled back by 0.5');

  assertEquals(editor.setAttribute('title', 'text', 'My Diagram v2'), 'text#title updated: text="My Diagram v2"');
  assertEquals(editor.undo(), 'text#title updated: text="My Diagram"');

  assertEquals(editor.deleteShape('c1'), 'circle#c1 deleted');
  assertEquals(editor.undo(), 'circle#c1 restored into svg');
  assertTrue(editor.requireDocument().has('c1'));
});

test('Editor groups, ungroups, adds to and reorders shapes', () => {
  const editor = makeEditor();
  editor.init(800, 600);
  editor.createShape('rect', 'bg', ['0', '0', '800', '600']);
  editor.createShape('circle', 'c1', ['100', '100', '20']);
  editor.createShape('rect', 'box', ['200', '80', '60', '60']);

  assertEquals(editor.groupShapes('markers', ['c1', 'box']), 'g#markers created with 2 children');
  assertEquals(childIds(editor.requireDocument().root), ['bg', 'markers']);
  assertEquals(childIds(requireContainer(editor.requireDocument(), 'markers')), ['c1', 'box']);

  assertEquals(editor.addToGroup('markers', 'bg'), 'rect#bg added to g#markers');
  assertEquals(childIds(requireContainer(editor.requireDocument(), 'markers')), ['c1', 'box', 'bg']);

  assertEquals(editor.bringToFront('c1'), 'circle#c1 moved to front');
  assertEquals(editor.requireDocument().require('c1').label, 'circle#c1');
  assertEquals(editor.sendToBack('c1'), 'circle#c1 moved to back');

  // A nested container can be ungrouped; children keep their order.
  editor.createShape('g', 'outer', []);
  editor.createShape('g', 'inner', ['in', 'outer']);
  editor.createShape('rect', 'inside', ['0', '0', '10', '10', 'in', 'inner']);
  assertEquals(editor.ungroupShape('inner'), 'g#inner ungrouped (1 child promoted)');
  assertEquals(childIds(requireContainer(editor.requireDocument(), 'outer')), ['inside']);
  assertEquals(editor.undo(), 'g#inner regrouped');
});

test('Editor requires nested groups for ungroup and reports contract errors', () => {
  const editor = makeEditor();
  editor.init(800, 600);
  editor.createShape('g', 'scene', []);
  editor.createShape('rect', 'r1', ['0', '0', '10', '10', 'in', 'scene']);

  assertThrows(() => editor.ungroupShape('scene'), 'cannot ungroup top-level container: scene');
  assertThrows(() => editor.ungroupShape('r1'), 'not a container: r1');
  assertThrows(() => editor.groupShapes('bad', ['r1', 'scene']), 'cannot group a container into its own descendant: scene');
  assertThrows(() => editor.addToGroup('scene', 'scene'), 'cannot addto a container into its own descendant: scene');
  assertThrows(() => editor.addToGroup('r1', 'scene'), 'not a container: r1');
  assertThrows(() => editor.moveShape('nope', 1, 1), 'no such shape: nope');
  assertThrows(() => editor.scaleShape('r1', 0), 'scale factor must be positive');
  assertThrows(() => editor.setAttribute('r1', 'color', 'red'), 'unknown attribute: color');
});

test('Editor keeps a failed edit side-effect free while preserving earlier undo units', () => {
  const editor = makeEditor();
  editor.init(800, 600);
  editor.createShape('rect', 'r1', ['10', '20', '100', '50']);
  editor.createShape('rect', 'r2', ['0', '0', '10', '10']);

  assertThrows(() => editor.deleteShape('nope'), 'no such shape: nope');
  assertEquals(editor.requireDocument().countElements(), 2);
  assertEquals(editor.undo(), 'rect#r2 removed');
  assertEquals(childIds(editor.requireDocument().root), ['r1']);
  assertEquals(editor.requireDocument().require('r1').readAttribute('x'), '10');
});
