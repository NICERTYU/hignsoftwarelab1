import { assertEquals, assertEqual, assertThrows, assertTrue, test } from '../harness.ts';
import { Circle } from '../../plugins/builtin-shapes/src/Circle.ts';
import { Ellipse } from '../../plugins/builtin-shapes/src/Ellipse.ts';
import { Group } from '../../plugins/builtin-shapes/src/Group.ts';
import { Line } from '../../plugins/builtin-shapes/src/Line.ts';
import { Rect } from '../../plugins/builtin-shapes/src/Rect.ts';
import { Shape } from '../../src/kernel/domain/Shape.ts';
import { TextShape } from '../../plugins/builtin-shapes/src/TextShape.ts';

// ---------------------------------------------------------------------------
// Registry metadata (static side used by ShapeFactory)
// ---------------------------------------------------------------------------

test('shape classes expose typeId, minimumArgumentCount and label', () => {
  assertEquals([Rect.typeId, Rect.minimumArgumentCount], ['rect', 4]);
  assertEquals([Circle.typeId, Circle.minimumArgumentCount], ['circle', 3]);
  assertEquals([Ellipse.typeId, Ellipse.minimumArgumentCount], ['ellipse', 4]);
  assertEquals([Line.typeId, Line.minimumArgumentCount], ['line', 4]);
  assertEquals([TextShape.typeId, TextShape.minimumArgumentCount], ['text', 3]);
  assertEquals([Group.typeId, Group.minimumArgumentCount], ['g', 0]);

  assertEqual(new Rect('r1', 0, 0, 1, 1).label, 'rect#r1');
  assertEqual(new TextShape('t1', 0, 0, 'x').typeName, 'text');
  assertEqual(new Group('g1').label, 'g#g1');
});

test('leaf shapes are leaves, Group is a container', () => {
  const leaves: readonly Shape[] = [
    new Rect('r1', 0, 0, 1, 1),
    new Circle('c1', 0, 0, 1),
    new Ellipse('e1', 0, 0, 1, 1),
    new Line('l1', 0, 0, 1, 1),
    new TextShape('t1', 0, 0, 'x'),
  ];
  for (const leaf of leaves) {
    assertEqual(leaf.isContainer, false, `${leaf.typeName} must be a leaf`);
  }
  assertEqual(new Group('g1').isContainer, true);
});

// ---------------------------------------------------------------------------
// geometryEntries / treeGeometry / showDetailLines (display + save contract)
// ---------------------------------------------------------------------------

test('Rect renders canonical geometry for save, tree and show', () => {
  const rect = new Rect('r1', 10, 20, 100, 50);
  assertEquals(rect.geometryEntries(), [
    ['x', '10'],
    ['y', '20'],
    ['width', '100'],
    ['height', '50'],
  ]);
  assertEqual(rect.treeGeometry(), 'x=10 y=20 w=100 h=50');
  assertEquals(rect.showDetailLines(), ['x=10 y=20 width=100 height=50']);
});

test('Circle renders canonical geometry for save, tree and show', () => {
  const circle = new Circle('c1', 100, 100, 20);
  assertEquals(circle.geometryEntries(), [
    ['cx', '100'],
    ['cy', '100'],
    ['r', '20'],
  ]);
  assertEqual(circle.treeGeometry(), 'cx=100 cy=100 r=20');
  assertEquals(circle.showDetailLines(), ['cx=100 cy=100 r=20']);
});

test('Ellipse renders canonical geometry for save, tree and show', () => {
  const ellipse = new Ellipse('e1', 1, 2, 3, 4);
  assertEquals(ellipse.geometryEntries(), [
    ['cx', '1'],
    ['cy', '2'],
    ['rx', '3'],
    ['ry', '4'],
  ]);
  assertEqual(ellipse.treeGeometry(), 'cx=1 cy=2 rx=3 ry=4');
  assertEquals(ellipse.showDetailLines(), ['cx=1 cy=2 rx=3 ry=4']);
});

test('Line renders endpoints as a point-to-point summary', () => {
  const line = new Line('l1', 280, 130, 520.5, 130);
  assertEquals(line.geometryEntries(), [
    ['x1', '280'],
    ['y1', '130'],
    ['x2', '520.5'],
    ['y2', '130'],
  ]);
  assertEqual(line.treeGeometry(), '(280,130) -> (520.5,130)');
  assertEquals(line.showDetailLines(), ['x1=280 y1=130 x2=520.5 y2=130']);
});

test('TextShape exposes the payload as an own attribute, not as geometry', () => {
  const text = new TextShape('t1', 20, 40, 'My Diagram');
  assertEquals(text.geometryEntries(), [
    ['x', '20'],
    ['y', '40'],
  ]);
  assertEqual(text.treeGeometry(), '(20,40) "My Diagram"');
  assertEquals(text.showDetailLines(), ['x=20 y=40', 'text="My Diagram"']);
  assertEqual(text.readAttribute('text'), 'My Diagram');
  assertEqual(text.readAttribute('x'), '20');
});

test('TextShape quotes and escapes payloads in tree/show output', () => {
  const text = new TextShape('t1', 155, 135, 'say "hi"');
  assertEqual(text.treeGeometry(), '(155,135) "say \\"hi\\""');
  assertEquals(text.showDetailLines(), ['x=155 y=135', 'text="say \\"hi\\""']);

  const chinese = new TextShape('t2', 155, 135, '开始');
  assertEqual(chinese.treeGeometry(), '(155,135) "开始"');
});

test('Group has no geometry of its own', () => {
  const group = new Group('markers');
  assertEquals(group.geometryEntries(), []);
  assertEqual(group.treeGeometry(), '');
  assertEquals(group.showDetailLines(), []);
  assertEquals(group.showLines(), []);
});

test('showLines puts presentation attributes on their own line', () => {
  const text = new TextShape('t1', 20, 40, 'hi');
  text.setAttribute('fill', 'red');
  assertEquals(text.showLines(), ['x=20 y=40', 'text="hi"', 'fill=red']);

  const line = new Line('l1', 0, 0, 10, 10);
  line.setAttribute('stroke', 'black');
  line.setAttribute('stroke-width', '2');
  assertEquals(line.showLines(), ['x1=0 y1=0 x2=10 y2=10', 'stroke=black stroke-width=2']);
});

// ---------------------------------------------------------------------------
// translate: position attributes only
// ---------------------------------------------------------------------------

test('translate moves only position attributes', () => {
  const rect = new Rect('r1', 10, 20, 100, 50);
  rect.translate(5, -5);
  assertEquals(rect.geometryEntries(), [
    ['x', '15'],
    ['y', '15'],
    ['width', '100'],
    ['height', '50'],
  ]);

  const circle = new Circle('c1', 1, 2, 3);
  circle.translate(10, 20);
  assertEqual(circle.treeGeometry(), 'cx=11 cy=22 r=3');

  const ellipse = new Ellipse('e1', 1, 2, 3, 4);
  ellipse.translate(-1, -2);
  assertEqual(ellipse.treeGeometry(), 'cx=0 cy=0 rx=3 ry=4');

  const line = new Line('l1', 0, 0, 10, 10);
  line.translate(3, 4);
  assertEqual(line.treeGeometry(), '(3,4) -> (13,14)');

  const text = new TextShape('t1', 1, 2, 'x');
  text.translate(1, 1);
  assertEqual(text.treeGeometry(), '(2,3) "x"');
});

test('translate keeps float noise out of the formatted output', () => {
  const rect = new Rect('r1', 0.1, 0.2, 1, 1);
  rect.translate(0.2, 0.1);
  assertEquals(rect.geometryEntries(), [
    ['x', '0.3'],
    ['y', '0.3'],
    ['width', '1'],
    ['height', '1'],
  ]);
});

// ---------------------------------------------------------------------------
// scaleGeometry: every numeric geometry attribute
// ---------------------------------------------------------------------------

test('scaleGeometry multiplies every numeric geometry attribute', () => {
  const rect = new Rect('r1', 1, 2, 3, 4);
  rect.scaleGeometry(2);
  assertEquals(rect.geometryEntries(), [
    ['x', '2'],
    ['y', '4'],
    ['width', '6'],
    ['height', '8'],
  ]);

  const circle = new Circle('c1', 10, 20, 5);
  circle.scaleGeometry(0.5);
  assertEqual(circle.treeGeometry(), 'cx=5 cy=10 r=2.5');

  const ellipse = new Ellipse('e1', 2, 4, 6, 8);
  ellipse.scaleGeometry(0.5);
  assertEqual(ellipse.treeGeometry(), 'cx=1 cy=2 rx=3 ry=4');

  const line = new Line('l1', 1, 2, 3, 4);
  line.scaleGeometry(10);
  assertEqual(line.treeGeometry(), '(10,20) -> (30,40)');

  const text = new TextShape('t1', 5, 10, 'x');
  text.scaleGeometry(2);
  assertEqual(text.treeGeometry(), '(10,20) "x"');
});

test('scaleGeometry rounds float noise in the formatted output', () => {
  const rect = new Rect('r1', 1, 2, 3, 4);
  rect.scaleGeometry(0.1);
  assertEquals(rect.geometryEntries(), [
    ['x', '0.1'],
    ['y', '0.2'],
    ['width', '0.3'],
    ['height', '0.4'],
  ]);
});

test('Group applies translate and scale recursively to every descendant', () => {
  const group = new Group('g1');
  const rect = new Rect('r1', 10, 20, 30, 40);
  const nested = new Group('g2');
  const circle = new Circle('c1', 1, 1, 2);
  group.appendChild(rect);
  group.appendChild(nested);
  nested.appendChild(circle);

  group.translate(5, 7);
  assertEqual(rect.treeGeometry(), 'x=15 y=27 w=30 h=40');
  assertEqual(circle.treeGeometry(), 'cx=6 cy=8 r=2');

  group.scaleGeometry(2);
  assertEqual(rect.treeGeometry(), 'x=30 y=54 w=60 h=80');
  assertEqual(circle.treeGeometry(), 'cx=12 cy=16 r=4');
});

// ---------------------------------------------------------------------------
// setAttribute whitelist / errors (spec §4.1 + §4.2)
// ---------------------------------------------------------------------------

test('geometry attributes are settable through the whitelist', () => {
  const rect = new Rect('r1', 0, 0, 1, 1);
  rect.setAttribute('x', '30');
  rect.setAttribute('y', '-2');
  rect.setAttribute('width', '12.5');
  rect.setAttribute('height', '7');
  assertEquals(rect.geometryEntries(), [
    ['x', '30'],
    ['y', '-2'],
    ['width', '12.5'],
    ['height', '7'],
  ]);

  const circle = new Circle('c1', 0, 0, 1);
  circle.setAttribute('cx', '9');
  circle.setAttribute('cy', '8');
  circle.setAttribute('r', '7');
  assertEqual(circle.treeGeometry(), 'cx=9 cy=8 r=7');

  const ellipse = new Ellipse('e1', 0, 0, 1, 1);
  ellipse.setAttribute('rx', '5');
  ellipse.setAttribute('ry', '6');
  assertEqual(ellipse.treeGeometry(), 'cx=0 cy=0 rx=5 ry=6');

  const line = new Line('l1', 0, 0, 1, 1);
  line.setAttribute('x1', '1');
  line.setAttribute('y1', '2');
  line.setAttribute('x2', '3');
  line.setAttribute('y2', '4');
  assertEqual(line.treeGeometry(), '(1,2) -> (3,4)');

  const text = new TextShape('t1', 0, 0, 'x');
  text.setAttribute('text', 'My Diagram v2');
  assertEqual(text.treeGeometry(), '(0,0) "My Diagram v2"');
  text.setAttribute('text', '');
  assertEqual(text.readAttribute('text'), '');
  assertEqual(text.treeGeometry(), '(0,0) ""');
});

test('geometry setters reject garbage numbers with the NumberFormat message', () => {
  const rect = new Rect('r1', 0, 0, 1, 1);
  assertThrows(() => rect.setAttribute('x', 'nope'), 'invalid number: nope');
  assertThrows(() => rect.setAttribute('width', ''), 'invalid number: ');
});

test('unknown attributes are rejected with the exact spec message', () => {
  const rect = new Rect('r1', 0, 0, 1, 1);
  assertThrows(() => rect.setAttribute('cx', '1'), 'unknown attribute: cx');
  assertThrows(() => rect.setAttribute('color', 'red'), 'unknown attribute: color');

  const circle = new Circle('c1', 0, 0, 1);
  assertThrows(() => circle.setAttribute('width', '1'), 'unknown attribute: width');

  const line = new Line('l1', 0, 0, 1, 1);
  assertThrows(() => line.setAttribute('x', '1'), 'unknown attribute: x');

  const text = new TextShape('t1', 0, 0, 'x');
  assertThrows(() => text.setAttribute('content', 'x'), 'unknown attribute: content');

  assertThrows(() => new Group('g1').setAttribute('x', '1'), 'unknown attribute: x');
});

test('presentation attributes work on leaves and on groups', () => {
  const rect = new Rect('r1', 0, 0, 1, 1);
  rect.setAttribute('fill', 'red');
  rect.setAttribute('stroke', 'black');
  rect.setAttribute('stroke-width', '2.5');
  assertEquals(rect.presentationEntries, [
    ['fill', 'red'],
    ['stroke', 'black'],
    ['stroke-width', '2.5'],
  ]);
  assertEqual(rect.readAttribute('fill'), 'red');
  assertEqual(rect.readAttribute('stroke'), 'black');
  assertEqual(rect.readAttribute('stroke-width'), '2.5');

  const group = new Group('g1');
  group.setAttribute('fill', '#eee');
  assertEquals(group.presentationEntries, [['fill', '#eee']]);
  assertEquals(group.showLines(), ['fill=#eee']);
});

test('presentation attributes validate their values', () => {
  const rect = new Rect('r1', 0, 0, 1, 1);
  assertThrows(() => rect.setAttribute('fill', '   '), 'invalid attribute value: fill');
  assertThrows(() => rect.setAttribute('stroke', ''), 'invalid attribute value: stroke');
  assertThrows(() => rect.setAttribute('stroke-width', 'wide'), 'invalid number: wide');
});

// ---------------------------------------------------------------------------
// clone (memento source for undo/redo)
// ---------------------------------------------------------------------------

test('clone copies state and detaches the copy from its parent', () => {
  const group = new Group('g1');
  group.setAttribute('fill', '#eee');
  const rect = new Rect('r1', 1, 2, 3, 4);
  rect.setAttribute('fill', 'red');
  group.appendChild(rect);

  const copy = group.clone();
  assertEqual(copy.parent, null);
  assertEqual(copy.id, 'g1');
  assertEquals(copy.presentationEntries, [['fill', '#eee']]);
  assertEqual(copy.children.length, 1);

  const copyRect = copy.children[0];
  if (!(copyRect instanceof Rect)) {
    throw new Error('expected the cloned child to be a Rect');
  }
  assertEqual(copyRect.parent, copy);
  assertEquals(copyRect.geometryEntries(), [
    ['x', '1'],
    ['y', '2'],
    ['width', '3'],
    ['height', '4'],
  ]);
  assertEqual(copyRect.readAttribute('fill'), 'red');

  // Mutating the copy must not touch the original (undo snapshots rely on it).
  copy.translate(100, 100);
  assertEqual(rect.treeGeometry(), 'x=1 y=2 w=3 h=4');
  assertEqual(rect.parent, group);

  // And the original is still attached exactly once.
  assertEqual(group.children.length, 1);
});

test('a leaf clone keeps its own geometry and content', () => {
  const text = new TextShape('t1', 20, 40, 'hello');
  text.setAttribute('stroke', 'blue');
  const copy = text.clone();
  assertEqual(copy.parent, null);
  assertEqual(copy.id, 't1');
  assertEquals(copy.geometryEntries(), [
    ['x', '20'],
    ['y', '40'],
  ]);
  assertEqual(copy.readAttribute('text'), 'hello');
  assertEqual(copy.readAttribute('stroke'), 'blue');
});

// ---------------------------------------------------------------------------
// static create: param validation + NumberFormat parsing
// ---------------------------------------------------------------------------

test('static create parses params for every shape type', () => {
  const rect = Rect.create('r1', ['1', '2', '3', '4']);
  assertEqual(rect.treeGeometry(), 'x=1 y=2 w=3 h=4');
  assertEquals(rect.presentationEntries, []);

  const filledRect = Rect.create('r2', ['1', '2', '3', '4', '#eee']);
  assertEquals(filledRect.presentationEntries, [['fill', '#eee']]);

  const circle = Circle.create('c1', ['100', '100', '20', 'red']);
  assertEqual(circle.treeGeometry(), 'cx=100 cy=100 r=20');
  assertEquals(circle.presentationEntries, [['fill', 'red']]);

  const ellipse = Ellipse.create('e1', ['1', '2', '3', '4']);
  assertEqual(ellipse.treeGeometry(), 'cx=1 cy=2 rx=3 ry=4');

  const line = Line.create('l1', ['0', '0', '10', '20', 'black']);
  assertEqual(line.treeGeometry(), '(0,0) -> (10,20)');
  assertEquals(line.presentationEntries, [['stroke', 'black']]);

  const text = TextShape.create('t1', ['20', '40', 'hello world']);
  assertEqual(text.treeGeometry(), '(20,40) "hello world"');
  assertEqual(text.readAttribute('text'), 'hello world');

  const group = Group.create('g1', []);
  assertEqual(group.isContainer, true);
});

test('static create rejects wrong argument counts with per-type usage text', () => {
  assertThrows(
    () => Rect.create('r1', ['1', '2', '3']),
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]',
  );
  assertThrows(
    () => Rect.create('r1', ['1', '2', '3', '4', '#eee', 'extra']),
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]',
  );
  assertThrows(
    () => Circle.create('c1', ['1', '2']),
    'usage: create circle <id> <cx> <cy> <r> [fill] [in <containerId>]',
  );
  assertThrows(
    () => Ellipse.create('e1', ['1', '2', '3']),
    'usage: create ellipse <id> <cx> <cy> <rx> <ry> [fill] [in <containerId>]',
  );
  assertThrows(
    () => Line.create('l1', ['1', '2', '3']),
    'usage: create line <id> <x1> <y1> <x2> <y2> [stroke] [in <containerId>]',
  );
  assertThrows(
    () => TextShape.create('t1', ['1', '2']),
    'usage: create text <id> <x> <y> "<content>" [in <containerId>]',
  );
  assertThrows(
    () => TextShape.create('t1', ['1', '2', 'content', 'extra']),
    'usage: create text <id> <x> <y> "<content>" [in <containerId>]',
  );
  assertThrows(() => Group.create('g1', ['1']), 'usage: create g <id> [in <containerId>]');
});

test('static create reports invalid numbers via NumberFormat', () => {
  assertThrows(() => Rect.create('r1', ['x', '2', '3', '4']), 'invalid number: x');
  assertThrows(() => Circle.create('c1', ['1', '2', '']), 'invalid number: ');
  assertThrows(() => Line.create('l1', ['1', '2', '3', 'wide']), 'invalid number: wide');
});

test('static create accepts text payloads that look like commands or numbers', () => {
  const text = TextShape.create('t1', ['1', '2', 'in']);
  assertEqual(text.readAttribute('text'), 'in');
  assertEqual(text.treeGeometry(), '(1,2) "in"');

  const numeric = TextShape.create('t2', ['1', '2', '42']);
  assertEqual(numeric.treeGeometry(), '(1,2) "42"');
});
