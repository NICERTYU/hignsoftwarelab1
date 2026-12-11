import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { CreateCommand } from '../../src/kernel/commands/CreateCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import {
  addShape,
  buildShape,
  childIds,
  createDocument,
  requireContainer,
} from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('CreateCommand creates a root shape and can undo/redo it', () => {
  const host = new TestHost(createDocument());
  const history = new CommandHistory();
  const parsed = buildShape('rect', 'r1', ['10', '20', '100', '50', '#eee']);

  assertEquals(
    history.execute(new CreateCommand(parsed.shape, parsed.inContainerId), host),
    'rect#r1 created',
  );
  assertEquals(childIds(host.require().root), ['r1']);
  assertEquals(host.require().require('r1').readAttribute('fill'), '#eee');

  assertEquals(history.undo(host), 'rect#r1 removed');
  assertEquals(host.require().countElements(), 0);
  assertEquals(host.require().find('r1'), undefined);

  assertEquals(history.redo(host), 'rect#r1 created');
  assertEquals(childIds(host.require().root), ['r1']);
  assertEquals(host.require().require('r1').readAttribute('fill'), '#eee');
});

test('CreateCommand honours the trailing `in <containerId>` clause', () => {
  const document = createDocument();
  addShape(document, 'g', 'node1');
  const host = new TestHost(document);
  const history = new CommandHistory();
  const parsed = buildShape('rect', 'start', ['120', '100', '160', '60', '#4a90d9', 'in', 'node1']);

  assertEquals(parsed.inContainerId, 'node1');
  assertEquals(
    history.execute(new CreateCommand(parsed.shape, parsed.inContainerId), host),
    'rect#start created in g#node1',
  );
  assertEquals(childIds(requireContainer(host.require(), 'node1')), ['start']);
  assertEquals(host.require().require('start').readAttribute('x'), '120');
});

test('CreateCommand rejects a duplicate id without mutating the document', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const parsed = buildShape('circle', 'r1', ['1', '2', '3']);

  assertThrows(
    () => new CreateCommand(parsed.shape, parsed.inContainerId).execute(host),
    'id already exists: r1',
  );
  assertEquals(host.require().countElements(), 1);
  assertEquals(host.require().require('r1').label, 'rect#r1');
});

test('CreateCommand reports missing and non-container `in` targets', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '10', '10']);
  const host = new TestHost(document);

  const missing = buildShape('rect', 'r2', ['0', '0', '10', '10', 'in', 'node9']);
  assertThrows(
    () => new CreateCommand(missing.shape, missing.inContainerId).execute(host),
    'no such container: node9',
  );

  const leaf = buildShape('rect', 'r3', ['0', '0', '10', '10', 'in', 'bg']);
  assertThrows(
    () => new CreateCommand(leaf.shape, leaf.inContainerId).execute(host),
    'not a container: bg',
  );

  assertEquals(host.require().countElements(), 1);
  assertEquals(childIds(host.require().root), ['bg']);
});

test('CreateCommand supports `create g <id>`', () => {
  const host = new TestHost(createDocument());
  const parsed = buildShape('g', 'scene', []);
  assertEquals(new CreateCommand(parsed.shape, parsed.inContainerId).execute(host), 'g#scene created');
  assertEquals(host.require().require('scene').isContainer, true);
});
