import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { ScaleCommand } from '../../src/kernel/commands/ScaleCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('ScaleCommand multiplies all geometry of a leaf and undo divides it back', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new ScaleCommand('r1', 2), host), 'rect#r1 scaled by 2');
  assertEquals(host.require().require('r1').readAttribute('x'), '20');
  assertEquals(host.require().require('r1').readAttribute('y'), '40');
  assertEquals(host.require().require('r1').readAttribute('width'), '200');
  assertEquals(host.require().require('r1').readAttribute('height'), '100');

  assertEquals(history.undo(host), 'rect#r1 scaled back by 0.5');
  assertEquals(host.require().require('r1').readAttribute('x'), '10');
  assertEquals(host.require().require('r1').readAttribute('width'), '100');

  assertEquals(history.redo(host), 'rect#r1 scaled by 2');
  assertEquals(host.require().require('r1').readAttribute('width'), '200');
});

test('ScaleCommand recurses into container descendants (Composite semantics)', () => {
  const document = createDocument();
  addShape(document, 'g', 'node1');
  addShape(document, 'rect', 'start', ['120', '100', '160', '60'], 'node1');
  addShape(document, 'text', 'start-label', ['155', '135', 'start'], 'node1');
  const host = new TestHost(document);

  assertEquals(new ScaleCommand('node1', 2).execute(host), 'g#node1 scaled by 2');
  assertEquals(host.require().require('start').readAttribute('x'), '240');
  assertEquals(host.require().require('start').readAttribute('width'), '320');
  assertEquals(host.require().require('start-label').readAttribute('x'), '310');
  assertEquals(requireContainer(host.require(), 'node1').children.length, 2);
});

test('ScaleCommand rejects non-positive factors without mutating the document', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  const host = new TestHost(document);

  for (const factor of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
    assertThrows(() => new ScaleCommand('r1', factor).execute(host), 'scale factor must be positive');
  }
  assertEquals(host.require().require('r1').readAttribute('x'), '10');
  assertEquals(host.require().require('r1').readAttribute('width'), '100');
});

test('ScaleCommand by 0.5 reports the reciprocal on undo', () => {
  const document = createDocument();
  addShape(document, 'circle', 'c1', ['100', '100', '20']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new ScaleCommand('c1', 0.5), host), 'circle#c1 scaled by 0.5');
  assertEquals(host.require().require('c1').readAttribute('r'), '10');
  assertEquals(history.undo(host), 'circle#c1 scaled back by 2');
  assertEquals(host.require().require('c1').readAttribute('r'), '20');
});

test('ScaleCommand rejects a missing id without side effects', () => {
  const document = createDocument();
  const host = new TestHost(document);
  assertThrows(() => new ScaleCommand('nope', 2).execute(host), 'no such shape: nope');
  assertEquals(host.require().countElements(), 0);
});
