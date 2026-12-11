import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { GroupCommand } from '../../src/kernel/commands/GroupCommand.ts';
import { assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { addShape, childIds, createDocument, requireContainer, shapeFactory } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

const factory = shapeFactory();

test('GroupCommand collects shapes in argument order into a new root container', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '800', '600']);
  addShape(document, 'circle', 'c1', ['100', '100', '20']);
  addShape(document, 'rect', 'box', ['200', '80', '60', '60']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(
    history.execute(new GroupCommand('markers', ['c1', 'box'], factory), host),
    'g#markers created with 2 children',
  );
  assertEquals(childIds(host.require().root), ['bg', 'markers']);
  assertEquals(childIds(requireContainer(host.require(), 'markers')), ['c1', 'box']);
  assertEquals(host.require().require('c1').parent?.label, 'g#markers');
  assertEquals(host.require().require('box').parent?.label, 'g#markers');
  assertTrue(
    host.require().require('c1') === requireContainer(host.require(), 'markers').children[0],
  );
});

test('GroupCommand uses the singular child wording for one target', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  assertEquals(
    new GroupCommand('scene', ['bg'], factory).execute(host),
    'g#scene created with 1 child',
  );
});

test('GroupCommand undo restores the collected shapes to their original parents and order', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'circle', 'c1', ['0', '0', '5']);
  addShape(document, 'text', 't1', ['0', '0', 'x']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  history.execute(new GroupCommand('markers', ['r1', 'c1'], factory), host);
  assertEquals(childIds(host.require().root), ['t1', 'markers']);

  assertEquals(history.undo(host), 'g#markers grouping undone');
  assertEquals(childIds(host.require().root), ['r1', 'c1', 't1']);
  assertEquals(host.require().require('r1').parent?.label, 'svg');
  assertEquals(host.require().find('markers'), undefined);

  assertEquals(history.redo(host), 'g#markers created with 2 children');
  assertEquals(childIds(host.require().root), ['t1', 'markers']);
  assertEquals(childIds(requireContainer(host.require(), 'markers')), ['r1', 'c1']);
});

test('GroupCommand can collect children out of an existing container', () => {
  const document = createDocument();
  addShape(document, 'g', 'old');
  addShape(document, 'circle', 'c1', ['0', '0', '5'], 'old');
  const host = new TestHost(document);

  assertEquals(
    new GroupCommand('fresh', ['c1'], factory).execute(host),
    'g#fresh created with 1 child',
  );
  assertEquals(childIds(host.require().root), ['old', 'fresh']);
  assertEquals(childIds(requireContainer(host.require(), 'old')), []);
  assertEquals(childIds(requireContainer(host.require(), 'fresh')), ['c1']);
});

test('GroupCommand rejects a container grouped with its own descendant', () => {
  const document = createDocument();
  addShape(document, 'g', 'markers');
  addShape(document, 'circle', 'c1', ['0', '0', '5'], 'markers');
  const host = new TestHost(document);

  assertThrows(
    () => new GroupCommand('bad', ['c1', 'markers'], factory).execute(host),
    'cannot group a container into its own descendant: markers',
  );
  assertEquals(childIds(host.require().root), ['markers']);
  assertEquals(childIds(requireContainer(host.require(), 'markers')), ['c1']);
});

test('GroupCommand rejects duplicate ids and a conflicting new id', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r2', ['0', '0', '10', '10']);
  const host = new TestHost(document);

  assertThrows(
    () => new GroupCommand('dup', ['r1', 'r1'], factory).execute(host),
    'duplicate id in group: r1',
  );
  assertThrows(
    () => new GroupCommand('r1', ['r2'], factory).execute(host),
    'id already exists: r1',
  );
  assertThrows(
    () => new GroupCommand('gx', ['nope'], factory).execute(host),
    'no such shape: nope',
  );
  assertEquals(childIds(host.require().root), ['r1', 'r2']);
});

test('GroupCommand requires at least one target', () => {
  const host = new TestHost(createDocument());
  assertThrows(
    () => new GroupCommand('g1', [], factory).execute(host),
    'usage: group <newId> <id1> <id2>…',
  );
  assertEquals(host.require().countElements(), 0);
});
