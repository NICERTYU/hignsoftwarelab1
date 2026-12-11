import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import { Repl } from '../../src/kernel/cli/Repl.ts';
import { CapturingWritable } from './support/CapturingWritable.ts';
import { TestSession } from './support/TestSession.ts';
import type { ScriptLine } from './support/TestSession.ts';

/**
 * End-to-end replay of the request document's §6 transcript
 * (`phase_cli_1.md` lines 328-389) through the real stack:
 * CommandLexer -> CommandDispatcher -> Editor -> real SvgParser/SvgWriter,
 * with an in-memory FileGateway.
 *
 * IMPORTANT — tree alignment: the §6 sample tree is hand-written and its
 * spacing is inconsistent. `doc/design-contracts.md` §5.4 (frozen contract)
 * defines the rule instead: siblings align their geometry column at
 * `max(label length) + 2`. The expected lines below are the RULE-BASED output
 * and deliberately differ from the hand-typed spaces of the request sample:
 *   - `├── rect#bg...`     request: 8 spaces, rule: 5 (max label `text#title`)
 *   - `├── rect#rect1...`  request: 2-ish/5 spaces, rule: 2
 *   - `├── text#t1...`     request: 8/5 spaces, rule: 5
 * Every other line matches the request sample exactly.
 */

const OTHER_SVG_PATH = fileURLToPath(new URL('../../examples/other.svg', import.meta.url));
// Repo-local expectation of the canonical file (examples/other.svg is the input).
const OTHER_SVG_CANONICAL = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">',
  '  <rect id="rect1" x="0" y="0" width="400" height="300" fill="#ffffff"/>',
  '  <text id="t1" x="10" y="290">imported</text>',
  '  <circle id="c1" cx="50" cy="50" r="10"/>',
  '  <g id="g1">',
  '    <rect id="r2" x="0" y="0" width="10" height="10"/>',
  '    <circle id="c2" cx="5" cy="5" r="2"/>',
  '  </g>',
  '  <ellipse id="e1" cx="1" cy="2" rx="3" ry="4"/>',
  '</svg>',
  '',
].join('\n');

// §6 tree after `group markers c1 box`, rule-based alignment (contract §5.4).
const SPEC6_TREE = [
  'svg (800x600)',
  '├── rect#bg     x=0 y=0 w=800 h=600 fill=#ffffff',
  '├── text#title  (20,40) "My Diagram"',
  '└── g#markers',
  '    ├── circle#c1  cx=100 cy=100 r=20 fill=red',
  '    └── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff',
];

// §6 tree after `read other.svg`, rule-based alignment (contract §5.4).
const SPEC6_READ_TREE = [
  'svg (400x300)',
  '├── rect#rect1  x=0 y=0 w=400 h=300 fill=#ffffff',
  '├── text#t1     (10,290) "imported"',
  '├── circle#c1   cx=50 cy=50 r=10',
  '├── g#g1',
  '│   ├── rect#r2    x=0 y=0 w=10 h=10',
  '│   └── circle#c2  cx=5 cy=5 r=2',
  '└── ellipse#e1  cx=1 cy=2 rx=3 ry=4',
];

/** §6 lines 332-389, in order; the first four responses create the drawing. */
const SPEC6_SCRIPT: readonly ScriptLine[] = [
  ['init 800 600', ['canvas 800x600 created']],
  ['create rect bg 0 0 800 600 #ffffff', ['rect#bg created']],
  ['create text title 20 40 "My Diagram"', ['text#title created']],
  ['create circle c1 100 100 20 red', ['circle#c1 created']],
  ['create rect box 200 80 60 60 #3366ff', ['rect#box created']],
  ['group markers c1 box', ['g#markers created with 2 children']],
  ['tree', SPEC6_TREE],
  ['move c1 30 0', ['circle#c1 moved to (130,100)']],
  ['undo', ['circle#c1 moved back to (100,100)']],
  ['redo', ['circle#c1 moved to (130,100)']],
  ['set title text "My Diagram v2"', ['text#title updated: text="My Diagram v2"']],
  ['undo', ['text#title updated: text="My Diagram"']],
  ['group bad c1 markers', ['error: cannot group a container into its own descendant: markers']],
  ['delete box', ['rect#box deleted']],
  ['undo', ['rect#box restored into g#markers']],
  ['save demo.svg', ['saved to demo.svg (5 elements)']],
  ['undo', ['error: undo not allowed after io command']],
  [
    'read other.svg',
    [
      'warning: assigned id rect1 to unnamed <rect>',
      'read other.svg (7 elements)',
    ],
  ],
  ['tree', SPEC6_READ_TREE],
];

test('spec §6 transcript: every printed line matches (rule-based tree alignment)', () => {
  const session = new TestSession();
  session.seedFile('other.svg', readFileSync(OTHER_SVG_PATH, 'utf8'));

  session.replay(SPEC6_SCRIPT);

  // The saved demo.svg must be the canonical SVG of the drawing at save time:
  // c1 was redo-moved to (130,100), the set/undo left "My Diagram", box came
  // back from undo, so the document has exactly the 5 elements reported.
  const demo = session.savedText('demo.svg');
  assertEquals(
    demo,
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">',
      '  <rect id="bg" x="0" y="0" width="800" height="600" fill="#ffffff"/>',
      '  <text id="title" x="20" y="40">My Diagram</text>',
      '  <g id="markers">',
      '    <circle id="c1" cx="130" cy="100" r="20" fill="red"/>',
      '    <rect id="box" x="200" y="80" width="60" height="60" fill="#3366ff"/>',
      '  </g>',
      '</svg>',
      '',
    ].join('\n'),
  );

  // The read document: canvas 400x300, 7 elements, ids assigned as required.
  const document = session.document();
  assertEqual(document.width, 400);
  assertEqual(document.height, 300);
  assertEqual(document.countElements(), 7);
  assertEquals(
    ['rect1', 't1', 'c1', 'g1', 'r2', 'c2', 'e1'].map((id) => document.find(id)?.label),
    ['rect#rect1', 'text#t1', 'circle#c1', 'g#g1', 'rect#r2', 'circle#c2', 'ellipse#e1'],
  );

  // `save` without argument uses the path remembered by `read`.
  assertEqual(session.run('save'), 'saved to other.svg (7 elements)');
  assertEquals(session.savedText('other.svg'), OTHER_SVG_CANONICAL);

  // read -> save -> read -> save is byte stable and the second read has no
  // auto-id warnings (every id is explicit now).
  assertEqual(session.run('read other.svg'), 'read other.svg (7 elements)');
  assertEqual(session.run('save'), 'saved to other.svg (7 elements)');
  assertEqual(session.savedText('other.svg'), OTHER_SVG_CANONICAL);
});

test('spec §6 transcript replayed through the real REPL (banner, prompts, stdout)', async () => {
  const session = new TestSession();
  const lines = [
    'init 800 600',
    'create rect bg 0 0 800 600 #ffffff',
    'create rect box 200 80 60 60 #3366ff',
    'group markers box bg',
    'tree',
    'move bg 10 20',
    'undo',
    '# this is a comment',
    '',
    'group bad bg markers',
    'delete box',
    'bogus',
  ];
  const output = new CapturingWritable();
  const repl = new Repl(session.dispatcher, {
    input: Readable.from(lines.map((line) => `${line}\n`)),
    output,
  });
  await repl.run();

  assertEquals(
    output.text,
    [
      "svg-editor 0.1 — type 'help' for commands\n",
      '\n',
      'svg> canvas 800x600 created\n',
      'svg> rect#bg created\n',
      'svg> rect#box created\n',
      'svg> g#markers created with 2 children\n',
      'svg> svg (800x600)\n',
      '└── g#markers\n',
      '    ├── rect#box  x=200 y=80 w=60 h=60 fill=#3366ff\n',
      '    └── rect#bg   x=0 y=0 w=800 h=600 fill=#ffffff\n',
      'svg> rect#bg moved to (10,20)\n',
      'svg> rect#bg moved back to (0,0)\n',
      'svg> svg> svg> error: cannot group a container into its own descendant: markers\n',
      'svg> rect#box deleted\n',
      'svg> error: unknown command: bogus\n',
      'svg> \n',
    ].join(''),
  );
});

test('spec §6 programmatic tree alignment follows max-label+2, not the hand-typed sample', () => {
  const session = new TestSession();
  session.replay(SPEC6_SCRIPT.slice(0, 7));
  const tree = session.lines('tree');

  // Rule check independent of the literal: for every sibling group the
  // geometry summaries start at the same column = prefix + connector +
  // max(child label length) + 2. Root children: rect#bg(7), text#title(10),
  // g#markers(9) => max label 10 => geometry starts at column 12.
  const childrenOfRoot = tree.slice(1, 4);
  const rectLine = (childrenOfRoot[0] as string).slice('├── '.length);
  const textLine = (childrenOfRoot[1] as string).slice('├── '.length);
  assertEqual(rectLine.indexOf('x=0'), 12, 'rect#bg geometry column');
  assertEqual(textLine.indexOf('(20,40)'), 12, 'text#title geometry column');
  // The request sample used 8 spaces after rect#bg; the frozen rule is 5.
  assertTrue((childrenOfRoot[0] as string).includes('rect#bg     x=0'));
});
