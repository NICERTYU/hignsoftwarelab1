import { assertEquals, assertEqual, assertThrows, assertTrue, test } from '../harness.ts';
import { Circle } from '../../src/domain/Circle.ts';
import { Group } from '../../src/domain/Group.ts';
import { NumberFormat } from '../../src/domain/NumberFormat.ts';
import { Rect } from '../../src/domain/Rect.ts';
import { ShapeFactory } from '../../src/domain/ShapeFactory.ts';
import type { ShapeTypeCreator } from '../../src/domain/ShapeFactory.ts';
import { TextShape } from '../../src/domain/TextShape.ts';

const KERNEL_TYPES = ['rect', 'circle', 'ellipse', 'line', 'text', 'g'];

// ---------------------------------------------------------------------------
// Registration
// ---------------------------------------------------------------------------

test('ShapeFactory.builtin() registers the six kernel types only', () => {
  const factory = ShapeFactory.builtin();
  for (const type of KERNEL_TYPES) {
    assertTrue(factory.hasType(type), `expected builtin type ${type} to be registered`);
  }
  assertEqual(factory.hasType('box'), false);
  assertEqual(factory.hasType('hexagon'), false);
  assertEqual(factory.hasType('svg'), false);
});

test('the default constructor registers the built-in types too', () => {
  const factory = new ShapeFactory();
  for (const type of KERNEL_TYPES) {
    assertTrue(factory.hasType(type), `expected default-constructed factory to know ${type}`);
  }
});

test('an explicit empty creator list leaves the registry empty', () => {
  const factory = new ShapeFactory([]);
  assertEqual(factory.hasType('rect'), false);
  assertEqual(factory.hasType('g'), false);
});

test('unknown types report the exact plugin error', () => {
  assertThrows(
    () => ShapeFactory.builtin().create('hexagon', 'h1', []),
    'unknown shape type: hexagon (is the plugin loaded?)',
  );
  assertThrows(
    () => ShapeFactory.builtin().create('box', 'b1', ['1', '2']),
    'unknown shape type: box (is the plugin loaded?)',
  );
  assertThrows(
    () => new ShapeFactory([]).create('rect', 'r1', ['1', '2', '3', '4']),
    'unknown shape type: rect (is the plugin loaded?)',
  );
});

test('register() is a working plugin extension point', () => {
  const factory = new ShapeFactory([]);
  const hexagon: ShapeTypeCreator = {
    typeId: 'hexagon',
    minimumArgumentCount: 1,
    create: (id, args) => new Rect(id, 0, 0, NumberFormat.parse(args[0] ?? ''), 1),
  };
  assertEqual(factory.hasType('hexagon'), false);
  factory.register(hexagon);
  assertEqual(factory.hasType('hexagon'), true);

  const parsed = factory.create('hexagon', 'h1', ['7']);
  assertEqual(parsed.inContainerId, null);
  assertEquals(parsed.shape.geometryEntries(), [
    ['x', '0'],
    ['y', '0'],
    ['width', '7'],
    ['height', '1'],
  ]);
});

// ---------------------------------------------------------------------------
// create: no in clause
// ---------------------------------------------------------------------------

test('create builds a detached shape when there is no in clause', () => {
  const parsed = ShapeFactory.builtin().create('rect', 'r1', ['10', '20', '100', '50', '#eee']);
  assertEqual(parsed.inContainerId, null);
  assertEqual(parsed.shape.id, 'r1');
  assertEqual(parsed.shape.parent, null);
  assertEquals(parsed.shape.geometryEntries(), [
    ['x', '10'],
    ['y', '20'],
    ['width', '100'],
    ['height', '50'],
  ]);
  assertEquals(parsed.shape.presentationEntries, [['fill', '#eee']]);
});

test('every builtin type is creatable through the factory', () => {
  const factory = ShapeFactory.builtin();
  const shapes = [
    factory.create('rect', 'r', ['0', '0', '1', '1']).shape,
    factory.create('circle', 'c', ['0', '0', '1']).shape,
    factory.create('ellipse', 'e', ['0', '0', '1', '1']).shape,
    factory.create('line', 'l', ['0', '0', '1', '1']).shape,
    factory.create('text', 't', ['0', '0', 'x']).shape,
    factory.create('g', 'g', []).shape,
  ];
  assertEquals(
    shapes.map((shape) => shape.typeName),
    KERNEL_TYPES,
  );
  for (const shape of shapes) {
    assertEqual(shape.parent, null);
  }
});

// ---------------------------------------------------------------------------
// create: trailing `in <containerId>` clause
// ---------------------------------------------------------------------------

test('create parses a trailing in clause for a group', () => {
  const parsed = ShapeFactory.builtin().create('g', 'node1', ['in', 'flowchart']);
  assertEqual(parsed.inContainerId, 'flowchart');
  assertEqual(parsed.shape.typeName, 'g');
  assertEqual(parsed.shape.isContainer, true);
  assertEquals(parsed.shape.geometryEntries(), []);
});

test('create parses a trailing in clause after optional fill/stroke params', () => {
  const factory = ShapeFactory.builtin();

  const rect = factory.create('rect', 'start', ['120', '100', '160', '60', '#4a90d9', 'in', 'node1']);
  assertEqual(rect.inContainerId, 'node1');
  assertEqual(rect.shape.id, 'start');
  assertEquals(rect.shape.geometryEntries(), [
    ['x', '120'],
    ['y', '100'],
    ['width', '160'],
    ['height', '60'],
  ]);
  assertEquals(rect.shape.presentationEntries, [['fill', '#4a90d9']]);

  const circle = factory.create('circle', 'c1', ['100', '100', '20', 'red', 'in', 'g1']);
  assertEqual(circle.inContainerId, 'g1');
  assertEquals(circle.shape.presentationEntries, [['fill', 'red']]);

  const line = factory.create('line', 'arrow1', ['280', '130', '520', '130', 'black', 'in', 'flowchart']);
  assertEqual(line.inContainerId, 'flowchart');
  assertEquals(line.shape.presentationEntries, [['stroke', 'black']]);

  const text = factory.create('text', 'start-label', ['155', '135', '开始', 'in', 'node1']);
  assertEqual(text.inContainerId, 'node1');
  assertEqual(text.shape.treeGeometry(), '(155,135) "开始"');
});

test('optional fill/stroke may be omitted before the in clause', () => {
  const factory = ShapeFactory.builtin();
  const circle = factory.create('circle', 'c1', ['1', '2', '3', 'in', 'g1']);
  assertEqual(circle.inContainerId, 'g1');
  assertEquals(circle.shape.presentationEntries, []);
  assertEqual(circle.shape.treeGeometry(), 'cx=1 cy=2 r=3');
});

test('a text payload that is literally "in" is not an in clause', () => {
  const factory = ShapeFactory.builtin();

  // create text t 1 2 "in": args length 3 < min 3 + 2, so no clause.
  const parsed = factory.create('text', 't', ['1', '2', 'in']);
  assertEqual(parsed.inContainerId, null);
  assertEqual(parsed.shape.readAttribute('text'), 'in');
  assertEqual(parsed.shape.treeGeometry(), '(1,2) "in"');

  // The same payload plus a real clause: content "in" in container g1.
  const withClause = factory.create('text', 't2', ['1', '2', 'in', 'in', 'g1']);
  assertEqual(withClause.inContainerId, 'g1');
  assertEqual(withClause.shape.readAttribute('text'), 'in');
});

test('a clause is only recognised when the second-to-last token is exactly "in"', () => {
  const factory = ShapeFactory.builtin();

  // "in" as an ordinary fill value, no clause: length 5 < min 4 + 2.
  const rect = factory.create('rect', 'r1', ['1', '2', '3', '4', 'in']);
  assertEqual(rect.inContainerId, null);
  assertEquals(rect.shape.presentationEntries, [['fill', 'in']]);

  // Trailing "in" without a container id is not a clause and is rejected by
  // the type creator as a bad argument count.
  assertThrows(
    () => factory.create('g', 'g1', ['in']),
    'usage: create g <id> [in <containerId>]',
  );
});

// ---------------------------------------------------------------------------
// create: argument validation is delegated to the shape class
// ---------------------------------------------------------------------------

test('create forwards argument count and number validation errors', () => {
  const factory = ShapeFactory.builtin();
  assertThrows(
    () => factory.create('rect', 'r1', ['1', '2', '3']),
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]',
  );
  assertThrows(
    () => factory.create('ellipse', 'e1', ['1', '2', '3']),
    'usage: create ellipse <id> <cx> <cy> <rx> <ry> [fill] [in <containerId>]',
  );
  assertThrows(
    () => factory.create('text', 't1', ['1', '2']),
    'usage: create text <id> <x> <y> "<content>" [in <containerId>]',
  );
  assertThrows(() => factory.create('circle', 'c1', ['a', '2', '3']), 'invalid number: a');
  assertThrows(
    () => factory.create('rect', 'r1', ['1', '2', '3', '4', '#eee', 'in']),
    'usage: create rect <id> <x> <y> <w> <h> [fill] [in <containerId>]',
  );
});

test('builtin shape classes are used, not bare copies', () => {
  const factory = ShapeFactory.builtin();
  const rect = factory.create('rect', 'r1', ['1', '2', '3', '4']).shape;
  const circle = factory.create('circle', 'c1', ['1', '2', '3']).shape;
  const group = factory.create('g', 'g1', []).shape;
  assertTrue(rect instanceof Rect);
  assertTrue(circle instanceof Circle);
  assertTrue(group instanceof Group);
  assertTrue(factory.create('text', 't1', ['1', '2', 'hi']).shape instanceof TextShape);
});

test('two factory instances do not share their registry', () => {
  const first = ShapeFactory.builtin();
  const second = ShapeFactory.builtin();
  first.register({
    typeId: 'hexagon',
    minimumArgumentCount: 0,
    create: (id) => new Rect(id, 0, 0, 1, 1),
  });
  assertEqual(first.hasType('hexagon'), true);
  assertEqual(second.hasType('hexagon'), false);
});

test('each create call returns a fresh, independent shape', () => {
  const factory = ShapeFactory.builtin();
  const first = factory.create('rect', 'r1', ['1', '2', '3', '4']).shape;
  const second = factory.create('rect', 'r1', ['1', '2', '3', '4']).shape;
  assertTrue(first !== second);
  first.translate(10, 10);
  assertEqual(second.treeGeometry(), 'x=1 y=2 w=3 h=4');
});
