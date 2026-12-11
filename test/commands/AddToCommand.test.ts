import { AddToCommand } from '../../src/kernel/commands/AddToCommand.ts';
import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('AddToCommand appends an existing shape to a container and undo restores its parent', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '800', '600']);
  addShape(document, 'g', 'markers');
  addShape(document, 'circle', 'c1', ['10', '10', '5']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new AddToCommand('markers', 'c1'), host), 'circle#c1 added to g#markers');
  assertEquals(childIds(host.require().root), ['bg', 'markers']);
  assertEquals(childIds(requireContainer(host.require(), 'markers')), ['c1']);
  assertEquals(host.require().require('c1').parent?.label, 'g#markers');

  assertEquals(history.undo(host), 'circle#c1 restored into svg');
  assertEquals(childIds(host.require().root), ['bg', 'markers', 'c1']);
  assertEquals(host.require().require('c1').parent?.label, 'svg');

  assertEquals(history.redo(host), 'circle#c1 added to g#markers');
});

test('AddToCommand appends as last child and reports the previous nested parent on undo', () => {
  const document = createDocument();
  addShape(document, 'g', 'old');
  addShape(document, 'g', 'target');
  addShape(document, 'rect', 'first', ['0', '0', '10', '10'], 'target');
  addShape(document, 'circle', 'c1', ['0', '0', '5'], 'old');
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new AddToCommand('target', 'c1'), host), 'circle#c1 added to g#target');
  assertEquals(childIds(requireContainer(host.require(), 'target')), ['first', 'c1']);
  assertEquals(history.undo(host), 'circle#c1 restored into g#old');
  assertEquals(childIds(requireContainer(host.require(), 'old')), ['c1']);
});

test('AddToCommand moves an already contained shape to the end (idempotent repeated move)', () => {
  const document = createDocument();
  addShape(document, 'g', 'target');
  addShape(document, 'rect', 'a', ['0', '0', '10', '10'], 'target');
  addShape(document, 'rect', 'b', ['0', '0', '10', '10'], 'target');
  const host = new TestHost(document);

  assertEquals(new AddToCommand('target', 'a').execute(host), 'rect#a added to g#target');
  assertEquals(childIds(requireContainer(host.require(), 'target')), ['b', 'a']);
  assertEquals(new AddToCommand('target', 'a').execute(host), 'rect#a added to g#target');
  assertEquals(childIds(requireContainer(host.require(), 'target')), ['b', 'a']);
});

test('AddToCommand rejects missing targets, leaves and self/descendant cycles', () => {
  const document = createDocument();
  addShape(document, 'g', 'outer');
  addShape(document, 'g', 'inner', [], 'outer');
  addShape(document, 'circle', 'c1', ['0', '0', '5'], 'inner');
  const host = new TestHost(document);

  assertThrows(() => new AddToCommand('nope', 'c1').execute(host), 'no such container: nope');
  assertThrows(() => new AddToCommand('outer', 'nope').execute(host), 'no such shape: nope');
  assertThrows(
    () => new AddToCommand('inner', 'inner').execute(host),
    'cannot addto a container into its own descendant: inner',
  );
  assertThrows(
    () => new AddToCommand('inner', 'outer').execute(host),
    'cannot addto a container into its own descendant: outer',
  );
  assertEquals(childIds(host.require().root), ['outer']);
  assertEquals(childIds(requireContainer(host.require(), 'inner')), ['c1']);
});

test('AddToCommand rejects a leaf as the target container', () => {
  const document = createDocument();
  addShape(document, 'rect', 'bg', ['0', '0', '10', '10']);
  addShape(document, 'circle', 'c1', ['0', '0', '5']);
  const host = new TestHost(document);

  assertThrows(() => new AddToCommand('bg', 'c1').execute(host), 'not a container: bg');
  assertEquals(childIds(host.require().root), ['bg', 'c1']);
});
