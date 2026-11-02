import { assertEquals, assertTrue, test } from '../harness.ts';
import { TestSession } from './support/TestSession.ts';

/**
 * Display-format conformance end-to-end: `tree` (inline geometry, sibling
 * alignment rule of contract §5.4), `tree <id>` subtrees, `show` (header,
 * indentation, text content), `canvas` formats and `help` coverage.
 */

const TREE_LINES = [
  'svg (800x600)',
  '├── rect#bg      x=0 y=0 w=800 h=600 fill=#ffffff',
  '├── text#title   (20,40) "My Diagram"',
  '├── g#markers',
  '│   ├── circle#c1  cx=100 cy=100 r=20 fill=red',
  '│   └── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff',
  '└── line#arrow1  (280,130) -> (520,130) stroke=black',
];

function displaySession(): TestSession {
  const session = new TestSession();
  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create rect bg 0 0 800 600 #ffffff', ['rect#bg created']],
    ['create text title 20 40 "My Diagram"', ['text#title created']],
    ['create g markers', ['g#markers created']],
    ['create circle c1 100 100 20 red in markers', ['circle#c1 created in g#markers']],
    ['create rect box 200 80 60 60 #3366ff in markers', ['rect#box created in g#markers']],
    ['create line arrow1 280 130 520 130 black', ['line#arrow1 created']],
  ]);
  return session;
}

test('tree: full document with inlined geometry and rule-based sibling alignment', () => {
  const session = displaySession();
  assertEquals(session.lines('tree'), TREE_LINES);

  // No line may carry trailing whitespace (padding only appears before a summary).
  for (const line of TREE_LINES) {
    assertTrue(!line.endsWith(' '), `tree line has trailing space: ${JSON.stringify(line)}`);
  }

  // Alignment rule: for each parent, all children's summaries start at the same
  // column, which is the longest child label + 2.
  const markersChildren = TREE_LINES.slice(4, 6);
  const circleLine = (markersChildren[0] as string).slice('│   ├── '.length);
  const rectLine = (markersChildren[1] as string).slice('│   └── '.length);
  // circle#c1 (9) is the longest label => geometry column 11.
  assertEquals(circleLine.indexOf('cx=100'), 11);
  assertEquals(rectLine.indexOf('x=200'), 11);
});

test('tree <id>: subtree rendering for container, leaf, group, text and line', () => {
  const session = displaySession();

  assertEquals(session.lines('tree markers'), [
    'g#markers',
    '├── circle#c1  cx=100 cy=100 r=20 fill=red',
    '└── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff',
  ]);
  assertEquals(session.lines('tree bg'), ['rect#bg  x=0 y=0 w=800 h=600 fill=#ffffff']);
  assertEquals(session.lines('tree title'), ['text#title  (20,40) "My Diagram"']);
  assertEquals(session.lines('tree c1'), ['circle#c1  cx=100 cy=100 r=20 fill=red']);
  assertEquals(session.lines('tree arrow1'), ['line#arrow1  (280,130) -> (520,130) stroke=black']);
});

test('tree: empty document prints only the svg root line', () => {
  const session = new TestSession();
  session.replay([
    ['init 320 240', ['canvas 320x240 created']],
    ['tree', ['svg (320x240)']],
  ]);
});

test('show: leaf, container, text, line and a group with presentation only', () => {
  const session = displaySession();
  session.replay([
    ['create g styled', ['g#styled created']],
    ['set styled fill blue', ['g#styled updated: fill="blue"']],
  ]);

  assertEquals(session.lines('show bg'), [
    'rect#bg  parent=svg',
    '  x=0 y=0 width=800 height=600',
    '  fill=#ffffff',
  ]);
  assertEquals(session.lines('show title'), [
    'text#title  parent=svg',
    '  x=20 y=40',
    '  text="My Diagram"',
  ]);
  assertEquals(session.lines('show markers'), ['g#markers  parent=svg']);
  assertEquals(session.lines('show c1'), [
    'circle#c1  parent=g#markers',
    '  cx=100 cy=100 r=20',
    '  fill=red',
  ]);
  assertEquals(session.lines('show arrow1'), [
    'line#arrow1  parent=svg',
    '  x1=280 y1=130 x2=520 y2=130',
    '  stroke=black',
  ]);
  assertEquals(session.lines('show styled'), ['g#styled  parent=svg', '  fill=blue']);

  // The header separator is exactly two spaces before `parent=`.
  for (const command of ['show bg', 'show title', 'show markers', 'show c1', 'show arrow1']) {
    const header = session.lines(command)[0] as string;
    assertTrue(header.includes('  parent='), `show header must use two spaces: ${header}`);
    assertTrue(!header.includes('   parent='), `show header must not use three spaces: ${header}`);
  }
});

test('canvas display/resize formats and tree root size update', () => {
  const session = new TestSession();
  session.replay([
    ['init 400.5 300.25', ['canvas 400.5x300.25 created']],
    ['canvas', ['canvas 400.5x300.25']],
    ['tree', ['svg (400.5x300.25)']],
    // One argument changes only the width.
    ['canvas 640', ['canvas resized to 640x300.25']],
    ['tree', ['svg (640x300.25)']],
    ['canvas 1024 768', ['canvas resized to 1024x768']],
    ['canvas', ['canvas 1024x768']],
  ]);
});

test('numeric formatting: geometry keeps up to 6 fractional digits without float noise', () => {
  const session = new TestSession();
  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create rect r 10.5 20.25 30.125 40.0625', ['rect#r created']],
    ['tree', ['svg (800x600)', '└── rect#r  x=10.5 y=20.25 w=30.125 h=40.0625']],
    ['move r 0.5 0.25', ['rect#r moved to (11,20.5)']],
    ['scale r 0.1', ['rect#r scaled by 0.1']],
    [
      'tree',
      ['svg (800x600)', '└── rect#r  x=1.1 y=2.05 w=3.0125 h=4.00625'],
    ],
  ]);
  // Save formats numbers with the same NumberFormat rules.
  assertEquals(session.lines('save numbers.svg'), ['saved to numbers.svg (1 elements)']);
  assertTrue(
    session.savedText('numbers.svg').includes(
      '<rect id="r" x="1.1" y="2.05" width="3.0125" height="4.00625"/>',
    ),
  );
});

test('help covers every command name and syntax', () => {
  const session = new TestSession();
  const help = session.lines('help').join('\n');
  const expectedSyntax = [
    'init [w] [h]',
    'read <file.svg>',
    'save [file.svg]',
    'canvas [w] [h]',
    'create <type> <id> [params…] [in <containerId>]',
    'delete <id>',
    'move <id> <dx> <dy>',
    'scale <id> <factor>',
    'set <id> <attr> <value>',
    'group <newId> <id1> <id2>…',
    'ungroup <gid>',
    'addto <gid> <id>',
    'front <id>',
    'back <id>',
    'tree [id]',
    'show <id>',
    'help',
    'undo',
    'redo',
  ];
  for (const syntax of expectedSyntax) {
    assertTrue(help.includes(syntax), `help must list the syntax: ${JSON.stringify(syntax)}`);
  }
  // All 19 kernel commands are documented (no box/plugin command in Phase 1).
  for (const command of [
    'init',
    'read',
    'save',
    'canvas',
    'create',
    'delete',
    'move',
    'scale',
    'set',
    'group',
    'ungroup',
    'addto',
    'front',
    'back',
    'tree',
    'show',
    'help',
    'undo',
    'redo',
  ]) {
    assertTrue(help.includes(command), `help must mention command ${command}`);
  }
  assertTrue(!help.includes('create box'), 'Phase 1 help must not advertise the plugin-phase box type');
});
