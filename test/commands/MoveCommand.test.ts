import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { MoveCommand } from '../../src/kernel/commands/MoveCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('MoveCommand reports the new position of a leaf and undo reports the old one', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  addShape(document, 'circle', 'c1', ['100', '100', '20']);
  addShape(document, 'text', 't1', ['20', '40', 'My Diagram']);
  addShape(document, 'line', 'e1', ['150', '100', '250', '100']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new MoveCommand('r1', 10, 20), host), 'rect#r1 moved to (20,40)');
  assertEquals(host.require().require('r1').readAttribute('x'), '20');
  assertEquals(host.require().require('r1').readAttribute('width'), '100');
  assertEquals(history.undo(host), 'rect#r1 moved back to (10,20)');
  assertEquals(host.require().require('r1').readAttribute('x'), '10');
  assertEquals(history.redo(host), 'rect#r1 moved to (20,40)');

  assertEquals(history.execute(new MoveCommand('c1', 30, 0), host), 'circle#c1 moved to (130,100)');
  assertEquals(history.execute(new MoveCommand('t1', -5, 2), host), 'text#t1 moved to (15,42)');
  assertEquals(history.execute(new MoveCommand('e1', 10, -5), host), 'line#e1 moved to (160,95)');
  assertEquals(host.require().require('e1').readAttribute('x2'), '260');
});

test('MoveCommand reports containers as a delta and moves the whole subtree', () => {
  const document = createDocument();
  addShape(document, 'g', 'node2');
  addShape(document, 'rect', 'process', ['520', '100', '160', '60'], 'node2');
  addShape(document, 'text', 'label', ['545', '135', 'process'], 'node2');
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new MoveCommand('node2', 0, 100), host), 'g#node2 moved by (0,100)');
  assertEquals(host.require().require('process').readAttribute('y'), '200');
  assertEquals(host.require().require('label').readAttribute('y'), '235');
  assertEquals(history.undo(host), 'g#node2 moved back by (0,-100)');
  assertEquals(host.require().require('process').readAttribute('y'), '100');
  assertEquals(history.redo(host), 'g#node2 moved by (0,100)');
  assertEquals(requireContainer(host.require(), 'node2').children.length, 2);
});

test('MoveCommand formats fractional deltas without float noise', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const message = new MoveCommand('r1', 0.1, 0.2).execute(host);
  assertEquals(message, 'rect#r1 moved to (0.1,0.2)');
  assertEquals(host.require().require('r1').readAttribute('x'), '0.1');
});

test('MoveCommand rejects a missing id without side effects', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  assertThrows(() => new MoveCommand('nope', 1, 1).execute(host), 'no such shape: nope');
  assertEquals(host.require().require('r1').readAttribute('x'), '0');
});
