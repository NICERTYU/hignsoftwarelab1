import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { SetAttributeCommand } from '../../src/kernel/commands/SetAttributeCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, createDocument } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('SetAttributeCommand sets text content and undo restores the previous content', () => {
  const document = createDocument();
  addShape(document, 'text', 'title', ['20', '40', 'My Diagram']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(
    history.execute(new SetAttributeCommand('title', 'text', 'My Diagram v2'), host),
    'text#title updated: text="My Diagram v2"',
  );
  assertEquals(host.require().require('title').readAttribute('text'), 'My Diagram v2');

  assertEquals(
    history.undo(host),
    'text#title updated: text="My Diagram"',
  );
  assertEquals(host.require().require('title').readAttribute('text'), 'My Diagram');

  assertEquals(
    history.redo(host),
    'text#title updated: text="My Diagram v2"',
  );
});

test('SetAttributeCommand quotes and escapes values in its feedback', () => {
  const document = createDocument();
  addShape(document, 'text', 't1', ['0', '0', 'a']);
  const host = new TestHost(document);

  assertEquals(
    new SetAttributeCommand('t1', 'text', 'say "hi"').execute(host),
    'text#t1 updated: text="say \\"hi\\""',
  );
  assertEquals(host.require().require('t1').readAttribute('text'), 'say "hi"');
});

test('SetAttributeCommand sets presentation attributes and geometry', () => {
  const document = createDocument();
  addShape(document, 'circle', 'c1', ['100', '100', '20']);
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new SetAttributeCommand('c1', 'fill', 'red'), host), 'circle#c1 updated: fill="red"');
  assertEquals(host.require().require('c1').readAttribute('fill'), 'red');
  // The attribute did not exist before, so undo reports that it was removed.
  assertEquals(history.undo(host), 'circle#c1 updated: fill removed');
  assertEquals(host.require().require('c1').readAttribute('fill'), undefined);

  assertEquals(history.execute(new SetAttributeCommand('r1', 'width', '120'), host), 'rect#r1 updated: width="120"');
  assertEquals(host.require().require('r1').readAttribute('width'), '120');
  assertEquals(history.undo(host), 'rect#r1 updated: width="100"');
  assertEquals(host.require().require('r1').readAttribute('width'), '100');

  assertEquals(
    history.execute(new SetAttributeCommand('c1', 'stroke-width', '2'), host),
    'circle#c1 updated: stroke-width="2"',
  );
  assertEquals(host.require().require('c1').readAttribute('stroke-width'), '2');
  assertEquals(history.undo(host), 'circle#c1 updated: stroke-width removed');
  assertEquals(host.require().require('c1').readAttribute('stroke-width'), undefined);
});

test('SetAttributeCommand rejects unknown attributes without side effects', () => {
  const document = createDocument();
  addShape(document, 'circle', 'c1', ['100', '100', '20', 'red']);
  const host = new TestHost(document);

  assertThrows(
    () => new SetAttributeCommand('c1', 'color', '#fff').execute(host),
    'unknown attribute: color',
  );
  assertEquals(host.require().require('c1').readAttribute('fill'), 'red');
});

test('SetAttributeCommand rejects invalid numbers for numeric attributes', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['10', '20', '100', '50']);
  const host = new TestHost(document);

  assertThrows(
    () => new SetAttributeCommand('r1', 'x', 'abc').execute(host),
    'invalid number: abc',
  );
  assertThrows(
    () => new SetAttributeCommand('r1', 'stroke-width', 'wide').execute(host),
    'invalid number: wide',
  );
  assertEquals(host.require().require('r1').readAttribute('x'), '10');
  assertEquals(host.require().require('r1').readAttribute('stroke-width'), undefined);
});

test('SetAttributeCommand rejects empty fill/stroke values', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  assertThrows(
    () => new SetAttributeCommand('r1', 'fill', '  ').execute(host),
    'invalid attribute value: fill',
  );
});
