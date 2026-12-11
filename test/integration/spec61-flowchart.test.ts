import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import type { Container } from '../../src/kernel/domain/Container.ts';
import { TestSession } from './support/TestSession.ts';
import type { ScriptLine } from './support/TestSession.ts';

/**
 * End-to-end replay of the request document's §6.1 two-node flowchart session
 * (`phase_cli_1.md` lines 425-475): containers built top-down with `in`,
 * nested groups, Chinese text payloads, container move/undo, `set`/undo and
 * the 8-element save.
 *
 * Tree-alignment deviation (contract §5.4 wins over the hand-written sample):
 * the request sample aligns node children to `longest label + 1` and pads
 * `line#arrow1` by hand; the frozen rule is `longest label + 2`, which is what
 * the expected lines below assert. The sample also omits `stroke=black` on
 * `line#arrow1` even though the session created it with `black`; the
 * formatter prints presentation attributes (same as the §6 sample's `fill=`).
 */

const SPEC61_TREE = [
  'svg (800x600)',
  '└── g#flowchart',
  '    ├── g#node1',
  '    │   ├── rect#start        x=120 y=100 w=160 h=60 fill=#4a90d9',
  '    │   └── text#start-label  (155,135) "开始"',
  '    ├── g#node2',
  '    │   ├── rect#process        x=520 y=100 w=160 h=60 fill=#f5a623',
  '    │   └── text#process-label  (545,135) "处理数据"',
  '    └── line#arrow1  (280,130) -> (520,130) stroke=black',
];

const SPEC61_SCRIPT: readonly ScriptLine[] = [
  ['init 800 600', ['canvas 800x600 created']],
  ['# 先建容器骨架，再往里放图形：每一步都显式表达归属', []],
  ['create g flowchart', ['g#flowchart created']],
  ['create g node1 in flowchart', ['g#node1 created in g#flowchart']],
  ['create rect start 120 100 160 60 #4a90d9 in node1', ['rect#start created in g#node1']],
  ['create text start-label 155 135 "开始" in node1', ['text#start-label created in g#node1']],
  ['create g node2 in flowchart', ['g#node2 created in g#flowchart']],
  ['create rect process 520 100 160 60 #f5a623 in node2', ['rect#process created in g#node2']],
  [
    'create text process-label 545 135 "处理数据" in node2',
    ['text#process-label created in g#node2'],
  ],
  ['# 连接线挂在流程图容器下', []],
  [
    'create line arrow1 280 130 520 130 black in flowchart',
    ['line#arrow1 created in g#flowchart'],
  ],
  ['tree', SPEC61_TREE],
  ['move node2 0 100', ['g#node2 moved by (0,100)']],
  ['undo', ['g#node2 moved back by (0,-100)']],
  ['set process-label text "处理数据 v2"', ['text#process-label updated: text="处理数据 v2"']],
  ['save flowchart.svg', ['saved to flowchart.svg (8 elements)']],
];

const FLOWCHART_SVG = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">',
  '  <g id="flowchart">',
  '    <g id="node1">',
  '      <rect id="start" x="120" y="100" width="160" height="60" fill="#4a90d9"/>',
  '      <text id="start-label" x="155" y="135">开始</text>',
  '    </g>',
  '    <g id="node2">',
  '      <rect id="process" x="520" y="100" width="160" height="60" fill="#f5a623"/>',
  '      <text id="process-label" x="545" y="135">处理数据 v2</text>',
  '    </g>',
  '    <line id="arrow1" x1="280" y1="130" x2="520" y2="130" stroke="black"/>',
  '  </g>',
  '</svg>',
  '',
].join('\n');

test('spec §6.1 flowchart: exact transcript, nested in clauses, tree and 8-element save', () => {
  const session = new TestSession();
  session.replay(SPEC61_SCRIPT);

  // Structure: three flowchart children, two nodes with rect+text each.
  const document = session.document();
  assertEqual(document.width, 800);
  assertEqual(document.height, 600);
  assertEqual(document.countElements(), 8);
  assertEquals(
    document.root.children.map((child) => child.label),
    ['g#flowchart'],
  );
  const flowchart = document.find('flowchart');
  assertTrue(flowchart !== undefined, 'g#flowchart must exist');
  const flowchartContainer = flowchart as Container;
  assertEqual(flowchartContainer.isContainer, true);
  assertEquals(
    flowchartContainer.children.map((child) => child.label),
    ['g#node1', 'g#node2', 'line#arrow1'],
  );
  assertEquals(
    ['start', 'start-label'].map((id) => document.find(id)?.parent?.label),
    ['g#node1', 'g#node1'],
  );
  assertEquals(
    ['process', 'process-label'].map((id) => document.find(id)?.parent?.label),
    ['g#node2', 'g#node2'],
  );
  assertEqual(document.find('start-label')?.readAttribute('text'), '开始');
  assertEqual(document.find('process-label')?.readAttribute('text'), '处理数据 v2');

  // The saved SVG is the canonical serialisation, Chinese text intact.
  assertEquals(session.savedText('flowchart.svg'), FLOWCHART_SVG);
});

test('spec §6.1: set + undo after save restores the same bytes (one undo unit)', () => {
  const session = new TestSession();
  session.replay(SPEC61_SCRIPT);

  // `save` locks history; the next edit unlocks it and is the only unit undone.
  assertEquals(
    session.lines('set process-label text "临时"'),
    ['text#process-label updated: text="临时"'],
  );
  assertEquals(
    session.lines('undo'),
    ['text#process-label updated: text="处理数据 v2"'],
  );
  assertEquals(session.lines('save flowchart2.svg'), ['saved to flowchart2.svg (8 elements)']);
  assertEqual(session.savedText('flowchart2.svg'), session.savedText('flowchart.svg'));

  // The second save locks history again; the next edit is the only unit that
  // the following undo removes (one edit command == one undo unit).
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('create g temp'), ['g#temp created']);
  assertEquals(session.lines('undo'), ['g#temp removed']);
});
