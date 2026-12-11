import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { DeleteCommand } from '../../src/kernel/commands/DeleteCommand.ts';
import { MoveCommand } from '../../src/kernel/commands/MoveCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

function makeHost(): { host: TestHost; history: CommandHistory } {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  addShape(document, 'rect', 'r2', ['0', '0', '10', '10']);
  return { host: new TestHost(document), history: new CommandHistory() };
}

test('CommandHistory clears the redo stack when a new edit succeeds', () => {
  const { host, history } = makeHost();
  history.execute(new MoveCommand('r1', 10, 0), host);
  history.execute(new MoveCommand('r2', 20, 0), host);

  assertEquals(history.undo(host), 'rect#r2 moved back to (0,0)');
  assertEquals(history.undo(host), 'rect#r1 moved back to (0,0)');

  history.execute(new MoveCommand('r1', 5, 5), host);
  assertThrows(() => history.redo(host), 'nothing to redo');
});

test('CommandHistory reports empty stacks', () => {
  const { host, history } = makeHost();
  assertThrows(() => history.undo(host), 'nothing to undo');
  assertThrows(() => history.redo(host), 'nothing to redo');
});

test('CommandHistory refuses undo/redo while locked by an io command', () => {
  const { host, history } = makeHost();
  history.execute(new MoveCommand('r1', 10, 0), host);
  history.lock();

  assertThrows(() => history.undo(host), 'undo not allowed after io command');
  assertThrows(() => history.redo(host), 'redo not allowed after io command');
  assertEquals(host.require().require('r1').readAttribute('x'), '10');

  // The next successful edit unlocks the history again.
  assertEquals(history.execute(new MoveCommand('r1', 1, 0), host), 'rect#r1 moved to (11,0)');
  assertEquals(history.undo(host), 'rect#r1 moved back to (10,0)');
});

test('CommandHistory clear() drops both stacks and locks until the next edit', () => {
  const { host, history } = makeHost();
  history.execute(new MoveCommand('r1', 10, 0), host);
  history.undo(host);
  history.clear();

  assertThrows(() => history.undo(host), 'undo not allowed after io command');
  assertThrows(() => history.redo(host), 'redo not allowed after io command');

  history.execute(new MoveCommand('r2', 3, 0), host);
  assertEquals(history.undo(host), 'rect#r2 moved back to (0,0)');
});

test('a failed command neither clears the redo stack nor touches the undo stack', () => {
  const { host, history } = makeHost();
  history.execute(new MoveCommand('r1', 10, 0), host);
  history.execute(new DeleteCommand('r2'), host);
  assertEquals(history.undo(host), 'rect#r2 restored into svg');

  // The redo stack survives a failed command.
  assertThrows(() => history.execute(new DeleteCommand('nope'), host), 'no such shape: nope');
  assertEquals(history.redo(host), 'rect#r2 deleted');

  // A failed command does not unlock a locked history either.
  history.lock();
  assertThrows(() => history.execute(new MoveCommand('nope', 1, 1), host), 'no such shape: nope');
  assertThrows(() => history.undo(host), 'undo not allowed after io command');
});

test('CommandHistory runs a multi-step undo/redo chain in order', () => {
  const { host, history } = makeHost();
  history.execute(new MoveCommand('r1', 10, 0), host);
  history.execute(new DeleteCommand('r2'), host);
  assertEquals(childIds(host.require().root), ['r1']);

  assertEquals(history.undo(host), 'rect#r2 restored into svg');
  assertEquals(childIds(host.require().root), ['r1', 'r2']);
  assertEquals(history.undo(host), 'rect#r1 moved back to (0,0)');
  assertEquals(host.require().require('r1').readAttribute('x'), '0');

  assertEquals(history.redo(host), 'rect#r1 moved to (10,0)');
  assertEquals(history.redo(host), 'rect#r2 deleted');
  assertEquals(childIds(host.require().root), ['r1']);
});
