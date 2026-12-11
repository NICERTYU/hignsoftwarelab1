import { BringToFrontCommand } from '../../src/kernel/commands/BringToFrontCommand.ts';
import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { SendToBackCommand } from '../../src/kernel/commands/SendToBackCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('BringToFrontCommand moves a shape to the end of its siblings and undo restores z-order', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r2', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r3', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new BringToFrontCommand('r1'), host), 'rect#r1 moved to front');
  assertEquals(childIds(host.require().root), ['r2', 'r3', 'r1']);
  assertEquals(host.require().require('r1').parent?.label, 'svg');

  assertEquals(history.undo(host), 'rect#r1 z-order restored');
  assertEquals(childIds(host.require().root), ['r1', 'r2', 'r3']);

  assertEquals(history.redo(host), 'rect#r1 moved to front');
  assertEquals(childIds(host.require().root), ['r2', 'r3', 'r1']);
});

test('SendToBackCommand moves a shape to the front of its siblings and undo restores z-order', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r2', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r3', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new SendToBackCommand('r3'), host), 'rect#r3 moved to back');
  assertEquals(childIds(host.require().root), ['r3', 'r1', 'r2']);

  assertEquals(history.undo(host), 'rect#r3 z-order restored');
  assertEquals(childIds(host.require().root), ['r1', 'r2', 'r3']);

  assertEquals(history.redo(host), 'rect#r3 moved to back');
  assertEquals(childIds(host.require().root), ['r3', 'r1', 'r2']);
});

test('front/back reorder only inside the shape own parent container', () => {
  const document = createDocument();
  addShape(document, 'g', 'g1');
  addShape(document, 'rect', 'a', ['0', '0', '10', '10'], 'g1');
  addShape(document, 'rect', 'b', ['0', '0', '10', '10'], 'g1');
  addShape(document, 'rect', 'outside', ['0', '0', '10', '10']);
  const host = new TestHost(document);

  assertEquals(new BringToFrontCommand('a').execute(host), 'rect#a moved to front');
  assertEquals(childIds(requireContainer(host.require(), 'g1')), ['b', 'a']);
  assertEquals(childIds(host.require().root), ['g1', 'outside']);

  assertEquals(new SendToBackCommand('a').execute(host), 'rect#a moved to back');
  assertEquals(childIds(requireContainer(host.require(), 'g1')), ['a', 'b']);
});

test('front/back keep the id index consistent and reject missing ids', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);

  new BringToFrontCommand('r1').execute(host);
  assertEquals(host.require().require('r1').readAttribute('width'), '10');
  assertThrows(() => new BringToFrontCommand('nope').execute(host), 'no such shape: nope');
  assertThrows(() => new SendToBackCommand('nope').execute(host), 'no such shape: nope');
});
