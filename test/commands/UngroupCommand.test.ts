import { CommandHistory } from '../../src/kernel/commands/CommandHistory.ts';
import { UngroupCommand } from '../../src/kernel/commands/UngroupCommand.ts';
import { assertEquals, assertThrows, test } from '../harness.ts';
import { addShape, childIds, createDocument, requireContainer } from '../support/fixtures.ts';
import { TestHost } from '../support/TestHost.ts';

test('UngroupCommand promotes children in order at the container position', () => {
  const document = createDocument();
  addShape(document, 'g', 'flowchart');
  addShape(document, 'g', 'node1', [], 'flowchart');
  addShape(document, 'rect', 'start', ['120', '100', '160', '60'], 'node1');
  addShape(document, 'text', 'label', ['155', '135', 'start'], 'node1');
  addShape(document, 'line', 'arrow1', ['280', '130', '520', '130'], 'flowchart');
  addShape(document, 'rect', 'outside', ['0', '0', '10', '10']);
  const host = new TestHost(document);
  const history = new CommandHistory();

  assertEquals(history.execute(new UngroupCommand('node1'), host), 'g#node1 ungrouped (2 children promoted)');
  assertEquals(childIds(host.require().root), ['flowchart', 'outside']);
  assertEquals(childIds(requireContainer(host.require(), 'flowchart')), ['start', 'label', 'arrow1']);
  assertEquals(host.require().find('node1'), undefined);
  assertEquals(host.require().require('start').parent?.label, 'g#flowchart');

  assertEquals(history.undo(host), 'g#node1 regrouped');
  assertEquals(childIds(requireContainer(host.require(), 'flowchart')), ['node1', 'arrow1']);
  assertEquals(childIds(requireContainer(host.require(), 'node1')), ['start', 'label']);

  assertEquals(history.redo(host), 'g#node1 ungrouped (2 children promoted)');
  assertEquals(childIds(requireContainer(host.require(), 'flowchart')), ['start', 'label', 'arrow1']);
});

test('UngroupCommand uses the singular child wording for one promoted child', () => {
  const document = createDocument();
  addShape(document, 'g', 'outer');
  addShape(document, 'g', 'inner', [], 'outer');
  addShape(document, 'circle', 'c1', ['1', '2', '3'], 'inner');
  const host = new TestHost(document);

  assertEquals(new UngroupCommand('inner').execute(host), 'g#inner ungrouped (1 child promoted)');
  assertEquals(childIds(requireContainer(host.require(), 'outer')), ['c1']);
});

test('UngroupCommand restores the id index for promoted children', () => {
  const document = createDocument();
  addShape(document, 'g', 'outer');
  addShape(document, 'g', 'inner', [], 'outer');
  addShape(document, 'circle', 'c1', ['1', '2', '3'], 'inner');
  const host = new TestHost(document);

  new UngroupCommand('inner').execute(host);
  assertEquals(host.require().require('c1').parent?.label, 'g#outer');
  assertEquals(host.require().require('c1').readAttribute('r'), '3');
  assertEquals(host.require().has('inner'), false);
  assertEquals(host.require().has('c1'), true);
});

test('UngroupCommand rejects root-level containers', () => {
  const document = createDocument();
  addShape(document, 'g', 'scene');
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10'], 'scene');
  const host = new TestHost(document);

  assertThrows(
    () => new UngroupCommand('scene').execute(host),
    'cannot ungroup top-level container: scene',
  );
  assertEquals(childIds(host.require().root), ['scene']);
  assertEquals(childIds(requireContainer(host.require(), 'scene')), ['r1']);
});

test('UngroupCommand rejects leaf shapes and missing ids', () => {
  const document = createDocument();
  addShape(document, 'rect', 'r1', ['0', '0', '10', '10']);
  const host = new TestHost(document);

  assertThrows(() => new UngroupCommand('r1').execute(host), 'not a container: r1');
  assertThrows(() => new UngroupCommand('nope').execute(host), 'no such shape: nope');
  assertEquals(childIds(host.require().root), ['r1']);
});
