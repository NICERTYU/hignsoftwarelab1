import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { DeleteCommand } from '../../src/kernel/commands/DeleteCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('DeleteCommand deletes a root child and undo restores parent and index', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r2', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r3', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new DeleteCommand('r2'), host), 'rect#r2 deleted');
  assertEquals(childIds(host.require().root), ['r1', 'r3']);
  assertEquals(host.require().find('r2'), undefined);

  assertEquals(history.undo(host), 'rect#r2 restored into svg');
  assertEquals(childIds(host.require().root), ['r1', 'r2', 'r3']);
  assertEquals(host.require().require('r2').parent?.label, 'svg');

  assertEquals(history.redo(host), 'rect#r2 deleted');
  assertEquals(childIds(host.require().root), ['r1', 'r3']);
});

test('DeleteCommand deletes a container subtree and restores it at its old index', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '10', '10']);
  addShape(document, 'g', 'markers');
  addShape(document, 'circle', 'c1', ['10', '10', '5'], 'markers');
  addShape(document, 'rect', 'box', ['20', '20', '5', '5'], 'markers');
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new DeleteCommand('markers'), host), 'g#markers deleted');
  assertEquals(host.require().find('markers'), undefined);
  assertEquals(host.require().find('c1'), undefined);
  assertEquals(host.require().find('box'), undefined);
  assertEquals(host.require().countElements(), 1);

  assertEquals(history.undo(host), 'g#markers restored into svg');
  assertEquals(childIds(host.require().root), ['bg', 'markers']);
  assertEquals(childIds(requireContainer(host.require(), 'markers')), ['c1', 'box']);
  assertEquals(host.require().require('c1').parent?.label, 'g#markers');
});

test('DeleteCommand removes a nested child and undo restores its index inside the group', () => {
  const document = createDocument();
  addShape(document, 'g', 'g1');
  addShape(document, 'rect', 'a', ['0', '0', '10', '10'], 'g1');
  addShape(document, 'rect', 'b', ['0', '0', '10', '10'], 'g1');
  addShape(document, 'rect', 'c', ['0', '0', '10', '10'], 'g1');
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new DeleteCommand('b'), host), 'rect#b deleted');
  assertEquals(childIds(requireContainer(host.require(), 'g1')), ['a', 'c']);

  assertEquals(history.undo(host), 'rect#b restored into g#g1');
  assertEquals(childIds(requireContainer(host.require(), 'g1')), ['a', 'b', 'c']);
});

test('DeleteCommand rejects a missing id without side effects', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  assertThrows(() => new DeleteCommand('nope').execute(host), 'no such shape: nope');
  assertEquals(childIds(host.require().root), ['r1']);
});
