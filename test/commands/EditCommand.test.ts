import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { EditCommand } from '../../src/kernel/commands/EditCommand.ts';
import type { CommandOutcome } from '../../src/kernel/commands/EditCommand.ts';
import { CommandError } from '../../src/kernel/domain/CommandError.ts';
import type { Document } from '../../src/kernel/domain/Document.ts';
import { assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { addShape, childIds, createDocument } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

/** Successful command used to observe the memento protocol. */
class MoveRectCommand extends EditCommand {
  protected override apply(document: Document): CommandOutcome {
    document.require('r1').translate(5, 7);
    return { message: 'rect#r1 moved', undoMessage: 'rect#r1 moved back' };
  }
}

/** Mutates the document and then fails: `execute` must restore the snapshot. */
class MutateThenFailCommand extends EditCommand {
  protected override apply(document: Document): CommandOutcome {
    document.require('r1').translate(100, 100);
    throw new CommandError('boom');
  }
}

function makeDocument(): Document {
  const document = createDocument(400, 300);
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  return document;
}

test('EditCommand executes with before/after mementos and undo/redo swap them', () => {
  const host = new TestHost(makeDocument());
  const history = new CommandHistory();
  const command = new MoveRectCommand();

  assertEquals(history.execute(command, host), 'rect#r1 moved');
  assertEquals(host.require().require('r1').readAttribute('x'), '15');
  assertEquals(host.require().require('r1').readAttribute('y'), '27');

  assertEquals(history.undo(host), 'rect#r1 moved back');
  assertEquals(host.require().require('r1').readAttribute('x'), '10');
  assertEquals(host.require().require('r1').readAttribute('y'), '20');

  assertEquals(history.redo(host), 'rect#r1 moved');
  assertEquals(host.require().require('r1').readAttribute('x'), '15');
  assertEquals(host.require().require('r1').readAttribute('y'), '27');
});

test('a failing command leaves the document completely unchanged', () => {
  const before = makeDocument();
  const host = new TestHost(before);
  const command = new MutateThenFailCommand();

  const error = assertThrows(() => command.execute(host), 'boom');
  assertTrue(error instanceof CommandError);

  const after = host.require();
  assertEquals(after.countElements(), 1);
  assertEquals(childIds(after.root), ['r1']);
  assertEquals(after.require('r1').readAttribute('x'), '10');
  assertEquals(after.require('r1').readAttribute('y'), '20');
  // The id index is consistent again, not just the shape data.
  assertTrue(after.has('r1'));
});

test('EditCommand throws the no-document error when the host is empty', () => {
  const host = new TestHost(null);
  assertThrows(
    () => new MoveRectCommand().execute(host),
    "no document. use 'init' or 'read' first",
  );
});

test('undo/redo before execute is a programming error', () => {
  const host = new TestHost(makeDocument());
  const command = new MoveRectCommand();
  assertThrows(() => command.undo(host), 'command has not been executed');
  assertThrows(() => command.redo(host), 'command has not been executed');
});
