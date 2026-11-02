import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, test } from '../harness.ts';
import { TestSession } from './support/TestSession.ts';

/**
 * `read` / `save` round-trip stability, auto-id assignment and io failure
 * isolation, end-to-end through the real parser/writer (request document §2,
 * §4.2, §6; design contracts §5.4).
 */

const OTHER_SVG_PATH = fileURLToPath(new URL('../../examples/other.svg', import.meta.url));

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

test('read examples/other.svg: warning + 7 elements, canonical save, save->read->save stable', () => {
  const session = new TestSession();
  session.seedFile('other.svg', readFileSync(OTHER_SVG_PATH, 'utf8'));

  assertEquals(session.lines('read other.svg'), [
    'warning: assigned id rect1 to unnamed <rect>',
    'read other.svg (7 elements)',
  ]);
  assertEqual(session.document().countElements(), 7);
  assertEqual(session.document().sourcePath, 'other.svg');
  assertEqual(session.document().width, 400);
  assertEqual(session.document().height, 300);

  // `save` with no path writes back to the read path, canonically.
  assertEquals(session.lines('save'), ['saved to other.svg (7 elements)']);
  assertEqual(session.savedText('other.svg'), OTHER_SVG_CANONICAL);

  // The canonical file reads back without warnings and saves byte-identically.
  assertEquals(session.lines('read other.svg'), ['read other.svg (7 elements)']);
  assertEquals(session.lines('save'), ['saved to other.svg (7 elements)']);
  assertEqual(session.savedText('other.svg'), OTHER_SVG_CANONICAL);
});

test('auto ids: per tag name, sequence skips ids that appear explicitly', () => {
  const session = new TestSession();
  session.seedFile(
    'auto.svg',
    [
      '<?xml version="1.0"?>',
      '<svg width="10" height="10">',
      '  <rect x="0" y="0" width="1" height="1"/>',
      '  <rect id="rect2" x="1" y="1" width="1" height="1"/>',
      '  <rect x="2" y="2" width="1" height="1"/>',
      '  <circle cx="3" cy="3" r="1"/>',
      '</svg>',
      '',
    ].join('\n'),
  );

  assertEquals(session.lines('read auto.svg'), [
    'warning: assigned id rect1 to unnamed <rect>',
    'warning: assigned id rect3 to unnamed <rect>',
    'warning: assigned id circle1 to unnamed <circle>',
    'read auto.svg (4 elements)',
  ]);
  assertEquals(session.lines('tree'), [
    'svg (10x10)',
    '├── rect#rect1      x=0 y=0 w=1 h=1',
    '├── rect#rect2      x=1 y=1 w=1 h=1',
    '├── rect#rect3      x=2 y=2 w=1 h=1',
    '└── circle#circle1  cx=3 cy=3 r=1',
  ]);

  assertEquals(session.lines('save auto.svg'), ['saved to auto.svg (4 elements)']);
  const canonical = session.savedText('auto.svg');
  assertEquals(
    canonical,
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 10 10">',
      '  <rect id="rect1" x="0" y="0" width="1" height="1"/>',
      '  <rect id="rect2" x="1" y="1" width="1" height="1"/>',
      '  <rect id="rect3" x="2" y="2" width="1" height="1"/>',
      '  <circle id="circle1" cx="3" cy="3" r="1"/>',
      '</svg>',
      '',
    ].join('\n'),
  );
  // No warnings for the file we just wrote (all ids explicit) and stability.
  assertEquals(session.lines('read auto.svg'), ['read auto.svg (4 elements)']);
  assertEquals(session.lines('save'), ['saved to auto.svg (4 elements)']);
  assertEqual(session.savedText('auto.svg'), canonical);
});

test('viewBox fallback: canvas size comes from the viewBox when width/height are missing', () => {
  const session = new TestSession();
  session.seedFile(
    'viewbox.svg',
    '<svg viewBox="0 0 400 300"><rect id="r" x="0" y="0" width="1" height="1"/></svg>',
  );
  assertEquals(session.lines('read viewbox.svg'), ['read viewbox.svg (1 elements)']);
  assertEquals(session.lines('canvas'), ['canvas 400x300']);
  assertEquals(session.lines('tree'), ['svg (400x300)', '└── rect#r  x=0 y=0 w=1 h=1']);
  assertEquals(session.lines('save viewbox.svg'), ['saved to viewbox.svg (1 elements)']);
  assertEquals(
    session.savedText('viewbox.svg'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">',
      '  <rect id="r" x="0" y="0" width="1" height="1"/>',
      '</svg>',
      '',
    ].join('\n'),
  );
});

test('a CLI-built document (all six types, nesting, escaping) survives save->read->save', () => {
  const session = new TestSession();
  session.replay([
    ['init 400 200', ['canvas 400x200 created']],
    ['create g flow', ['g#flow created']],
    ['create rect start 30 70 120 60 #4a90d9 in flow', ['rect#start created in g#flow']],
    ['create circle c 10 10 5 red in flow', ['circle#c created in g#flow']],
    ['create ellipse e 1 2 3 4 in flow', ['ellipse#e created in g#flow']],
    ['create line l 0 0 10 10 black in flow', ['line#l created in g#flow']],
    ['create text t 5 6 "a < b & c" in flow', ['text#t created in g#flow']],
    ['set e fill #abc', ['ellipse#e updated: fill="#abc"']],
    ['set e stroke-width 1.5', ['ellipse#e updated: stroke-width="1.5"']],
  ]);
  const treeBefore = session.lines('tree');
  assertEquals(session.lines('save built.svg'), ['saved to built.svg (6 elements)']);
  const firstSave = session.savedText('built.svg');

  assertEquals(session.lines('read built.svg'), ['read built.svg (6 elements)']);
  assertEquals(session.lines('tree'), treeBefore, 'read must reproduce the same tree');
  assertEquals(session.lines('save built2.svg'), ['saved to built2.svg (6 elements)']);
  assertEqual(session.savedText('built2.svg'), firstSave, 'save->read->save must be byte stable');
});

test('element count: containers count, the root does not, empty documents are 0', () => {
  const session = new TestSession();
  session.replay([
    ['init', ['canvas 800x600 created']],
    ['save empty.svg', ['saved to empty.svg (0 elements)']],
    ['create g g', ['g#g created']],
    ['create rect r 0 0 1 1 in g', ['rect#r created in g#g']],
    ['create line l 0 0 1 1', ['line#l created']],
    ['save counted.svg', ['saved to counted.svg (3 elements)']],
  ]);
  assertEqual(session.document().countElements(), 3);
  assertEquals(session.lines('read counted.svg'), ['read counted.svg (3 elements)']);
});

test('io failures are isolated: failed save does not lock undo, failed read keeps the document', () => {
  const session = new TestSession();
  session.gateway.unwritable.add('locked.svg');
  session.seedFile('bad.svg', '<svg><rect id="x"/></svg>');

  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create rect r 0 0 5 5', ['rect#r created']],
  ]);
  const treeBefore = session.lines('tree');

  assertEquals(session.lines('save locked.svg'), ['error: cannot write file: locked.svg']);
  assertEquals(session.lines('tree'), treeBefore, 'a failed save must not change the document');
  // The failed save must not lock the history: undo still works.
  assertEquals(session.lines('undo'), ['rect#r removed']);
  assertEquals(session.lines('redo'), ['rect#r created']);

  assertEquals(session.lines('read missing.svg'), ['error: cannot read file: missing.svg']);
  assertEquals(session.lines('read bad.svg'), ['error: invalid svg: missing attribute "x" on rect']);
  assertEquals(session.lines('tree'), treeBefore, 'failed reads keep the current document');
  // The failed reads did not touch the history either.
  assertEquals(session.lines('undo'), ['rect#r removed']);
});
