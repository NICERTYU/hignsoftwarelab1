import { assertEquals, assertEqual, assertThrows, test } from '../harness.ts';
import { CommandDispatcher } from '../../src/kernel/cli/CommandDispatcher.ts';
import { CommandLexer } from '../../src/kernel/cli/CommandLexer.ts';
import { HelpFormatter } from '../../src/kernel/cli/HelpFormatter.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { createBuiltinCommandRegistry } from '../support/builtinTestRegistries.ts';
import { FakeEditor } from './support/FakeEditor.ts';

const NO_DOCUMENT = "no document. use 'init' or 'read' first";
const builtins = createBuiltinCommandRegistry();

test('dispatcher: empty token list prints nothing', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(), builtins);
  assertEquals(dispatcher.dispatch([]), '');
});

test('dispatcher: unknown command names are rejected', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(), builtins);
  assertThrows(() => dispatcher.dispatch(['frobnicate']), 'unknown command: frobnicate');
});

test('dispatcher: every document command requires a document first', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(null), builtins);
  const commands: readonly (readonly string[])[] = [
    ['save'],
    ['canvas'],
    ['create', 'rect', 'r1', '0', '0', '1', '1'],
    ['delete', 'r1'],
    ['move', 'r1', '1', '2'],
    ['scale', 'r1', '2'],
    ['set', 'r1', 'fill', 'red'],
    ['group', 'g1', 'r1'],
    ['ungroup', 'g1'],
    ['addto', 'g1', 'r1'],
    ['front', 'r1'],
    ['back', 'r1'],
    ['tree'],
    ['show', 'r1'],
    ['undo'],
    ['redo'],
  ];
  for (const tokens of commands) {
    assertThrows(() => dispatcher.dispatch(tokens), NO_DOCUMENT);
  }
  assertThrows(() => dispatcher.dispatch(['move']), NO_DOCUMENT);
});

test('dispatcher: init and read do not require a document; help is document-free', () => {
  const editor = new FakeEditor(null);
  const dispatcher = new CommandDispatcher(editor, builtins);
  assertEqual(dispatcher.dispatch(['init', '400', '300']), 'init(width=400, height=300)');
  assertEqual(dispatcher.dispatch(['init']), 'init(width=undefined, height=undefined)');
  assertEqual(dispatcher.dispatch(['read', 'a.svg']), 'read(a.svg)');
  assertEqual(
    new CommandDispatcher(new FakeEditor(null), builtins).dispatch(['help']),
    new HelpFormatter(builtins).format(),
  );
});

test('dispatcher: wrong argument counts report the usage syntax', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(new Document()), builtins);
  const cases: readonly (readonly [readonly string[], string])[] = [
    [['init', '1', '2', '3'], 'usage: init [w] [h]'],
    [['read'], 'usage: read <file.svg>'],
    [['save', 'a', 'b'], 'usage: save [file.svg]'],
    [['canvas', '1', '2', '3'], 'usage: canvas [w] [h]'],
    [['create', 'rect'], 'usage: create <type> <id> [params…] [in <containerId>]'],
    [['delete'], 'usage: delete <id>'],
    [['move', 'a', '1'], 'usage: move <id> <dx> <dy>'],
    [['scale', 'a'], 'usage: scale <id> <factor>'],
    [['set', 'a', 'b'], 'usage: set <id> <attr> <value>'],
    [['group', 'g1'], 'usage: group <newId> <id1> <id2>…'],
    [['ungroup'], 'usage: ungroup <gid>'],
    [['addto', 'g1'], 'usage: addto <gid> <id>'],
    [['front'], 'usage: front <id>'],
    [['back'], 'usage: back <id>'],
    [['tree', 'a', 'b'], 'usage: tree [id]'],
    [['show'], 'usage: show <id>'],
    [['help', 'x'], 'usage: help'],
    [['undo', 'x'], 'usage: undo'],
    [['redo', 'x'], 'usage: redo'],
  ];
  for (const [tokens, expected] of cases) {
    assertThrows(() => dispatcher.dispatch(tokens), expected);
  }
});

test('dispatcher: numeric arguments are parsed through NumberFormat', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(new Document()), builtins);
  assertEqual(dispatcher.dispatch(['move', 'c1', '3', '4']), 'moveShape(c1, 3, 4)');
  assertEqual(dispatcher.dispatch(['move', 'c1', '1.5', '-2']), 'moveShape(c1, 1.5, -2)');
  assertEqual(dispatcher.dispatch(['scale', 'c1', '2.5']), 'scaleShape(c1, 2.5)');
  assertEqual(dispatcher.dispatch(['init', '400']), 'init(width=400, height=undefined)');
  assertEqual(dispatcher.dispatch(['canvas', '400']), 'canvas(width=400, height=undefined)');
  assertThrows(() => dispatcher.dispatch(['move', 'c1', 'abc', '0']), 'invalid number: abc');
  assertThrows(() => dispatcher.dispatch(['scale', 'c1', 'nope']), 'invalid number: nope');
  assertThrows(() => dispatcher.dispatch(['init', 'wide']), 'invalid number: wide');
  assertThrows(() => dispatcher.dispatch(['canvas', 'x', 'y']), 'invalid number: x');
});

test('dispatcher: routes every editing command to its EditorApi method', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(new Document()), builtins);
  assertEquals(
    dispatcher.dispatch(['create', 'rect', 'r1', '1', '2', '3', '4']),
    'createShape(rect, r1, [1,2,3,4])',
  );
  assertEquals(dispatcher.dispatch(['delete', 'r1']), 'deleteShape(r1)');
  assertEquals(dispatcher.dispatch(['scale', 'r1', '2']), 'scaleShape(r1, 2)');
  assertEquals(dispatcher.dispatch(['set', 'r1', 'fill', 'red']), 'setAttribute(r1, fill, red)');
  assertEquals(dispatcher.dispatch(['group', 'g1', 'r1', 'c1']), 'groupShapes(g1, [r1,c1])');
  assertEquals(dispatcher.dispatch(['ungroup', 'g1']), 'ungroupShape(g1)');
  assertEquals(dispatcher.dispatch(['addto', 'g1', 'r1']), 'addToGroup(g1, r1)');
  assertEquals(dispatcher.dispatch(['front', 'r1']), 'bringToFront(r1)');
  assertEquals(dispatcher.dispatch(['back', 'r1']), 'sendToBack(r1)');
  assertEquals(dispatcher.dispatch(['save']), 'save(file=undefined)');
  assertEquals(dispatcher.dispatch(['save', 'demo.svg']), 'save(file=demo.svg)');
  assertEquals(dispatcher.dispatch(['canvas']), 'canvas(width=undefined, height=undefined)');
  assertEquals(dispatcher.dispatch(['undo']), 'undo()');
  assertEquals(dispatcher.dispatch(['redo']), 'redo()');
});

test('dispatcher: quoted values and in-clauses reach the editor unconverted', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(new Document()), builtins);
  const lexer = new CommandLexer();
  assertEqual(
    dispatcher.dispatch(lexer.tokenize('set t1 text "hello world"')),
    'setAttribute(t1, text, hello world)',
  );
  assertEqual(
    dispatcher.dispatch(lexer.tokenize('create rect r1 1 2 3 4 #fff in g1')),
    'createShape(rect, r1, [1,2,3,4,#fff,in,g1])',
  );
});

test('dispatcher: tree and show render from the current document', () => {
  const dispatcher = new CommandDispatcher(new FakeEditor(new Document(800, 600)), builtins);
  assertEquals(dispatcher.dispatch(['tree']), 'svg (800x600)');
  assertThrows(() => dispatcher.dispatch(['show', 'nope']), 'no such shape: nope');
  assertThrows(() => dispatcher.dispatch(['tree', 'nope']), 'no such shape: nope');
});
