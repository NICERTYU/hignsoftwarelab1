import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import { TestSession } from './support/TestSession.ts';

/**
 * Undo/redo + io-lock semantics end-to-end (request document §4.3 and design
 * contracts §4.4/§4.5):
 * - one edit command == one undo unit (group / ungroup / delete subtree);
 * - a new successful edit clears the redo stack; a failed command does not;
 * - init/read/save/canvas-resize lock undo AND redo until the next edit;
 * - display commands never enter the history and never unlock it;
 * - init/read clear the history; a failed command leaves the document
 *   byte-identical (save before/after comparison).
 */

function startedSession(): TestSession {
  const session = new TestSession();
  assertEquals(session.lines('init 800 600'), ['canvas 800x600 created']);
  return session;
}

test('undo unit: group is one unit (undo restores every collected shape at once)', () => {
  const session = startedSession();
  session.replay([
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
    ['create rect r2 20 20 10 10', ['rect#r2 created']],
    ['group g1 r1 r2', ['g#g1 created with 2 children']],
  ]);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '└── g#g1',
    '    ├── rect#r1  x=0 y=0 w=10 h=10',
    '    └── rect#r2  x=20 y=20 w=10 h=10',
  ]);

  assertEquals(session.lines('undo'), ['g#g1 grouping undone']);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '├── rect#r1  x=0 y=0 w=10 h=10',
    '└── rect#r2  x=20 y=20 w=10 h=10',
  ]);
  assertEquals(session.lines('redo'), ['g#g1 created with 2 children']);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '└── g#g1',
    '    ├── rect#r1  x=0 y=0 w=10 h=10',
    '    └── rect#r2  x=20 y=20 w=10 h=10',
  ]);
});

test('undo unit: ungroup is one unit and restores the container in place', () => {
  const session = startedSession();
  session.replay([
    ['create g outer', ['g#outer created']],
    ['create g inner in outer', ['g#inner created in g#outer']],
    ['create rect leaf 1 1 1 1 in inner', ['rect#leaf created in g#inner']],
    ['ungroup inner', ['g#inner ungrouped (1 child promoted)']],
  ]);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '└── g#outer',
    '    └── rect#leaf  x=1 y=1 w=1 h=1',
  ]);

  assertEquals(session.lines('undo'), ['g#inner regrouped']);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '└── g#outer',
    '    └── g#inner',
    '        └── rect#leaf  x=1 y=1 w=1 h=1',
  ]);
  assertEquals(session.lines('redo'), ['g#inner ungrouped (1 child promoted)']);
});

test('undo unit: deleting a whole subtree is one unit and restores parent + index', () => {
  const session = startedSession();
  session.replay([
    ['create rect top 0 0 5 5', ['rect#top created']],
    ['create g outer', ['g#outer created']],
    ['create rect leaf 1 1 1 1 in outer', ['rect#leaf created in g#outer']],
    ['create rect tail 9 9 9 9', ['rect#tail created']],
    ['delete outer', ['g#outer deleted']],
  ]);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '├── rect#top   x=0 y=0 w=5 h=5',
    '└── rect#tail  x=9 y=9 w=9 h=9',
  ]);
  // Whole subtree is gone including the nested id.
  assertEqual(session.document().find('leaf'), undefined);
  assertEqual(session.document().countElements(), 2);

  assertEquals(session.lines('undo'), ['g#outer restored into svg']);
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '├── rect#top   x=0 y=0 w=5 h=5',
    '├── g#outer',
    '│   └── rect#leaf  x=1 y=1 w=1 h=1',
    '└── rect#tail  x=9 y=9 w=9 h=9',
  ]);
  assertEqual(session.document().countElements(), 4);
  assertEquals(session.lines('redo'), ['g#outer deleted']);
});

test('redo stack: cleared by a new edit, preserved by a failed command', () => {
  const session = startedSession();
  session.replay([
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
    ['move r1 1 1', ['rect#r1 moved to (1,1)']],
    ['undo', ['rect#r1 moved back to (0,0)']],
  ]);
  // A new successful edit invalidates the redo branch.
  assertEquals(session.lines('move r1 2 2'), ['rect#r1 moved to (2,2)']);
  assertEquals(session.lines('redo'), ['error: nothing to redo']);

  // A failed command must keep the redo stack intact.
  assertEquals(session.lines('undo'), ['rect#r1 moved back to (0,0)']);
  assertEquals(session.lines('move missing 1 1'), ['error: no such shape: missing']);
  assertEquals(session.lines('redo'), ['rect#r1 moved to (2,2)']);
  assertEquals(session.lines('undo'), ['rect#r1 moved back to (0,0)']);
});

test('io lock: init/read/save/canvas-resize forbid undo and redo until the next edit', () => {
  const session = new TestSession();
  session.seedFile('one.svg', '<svg width="10" height="10"><rect id="a" x="0" y="0" width="1" height="1"/></svg>');

  // init locks immediately.
  assertEquals(session.lines('init 400 300'), ['canvas 400x300 created']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('redo'), ['error: redo not allowed after io command']);
  // Display commands do not unlock.
  session.lines('tree');
  session.lines('canvas');
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);

  // The next edit unlocks, and is the one command undo removes.
  assertEquals(session.lines('create rect a 0 0 1 1'), ['rect#a created']);
  assertEquals(session.lines('undo'), ['rect#a removed']);
  assertEquals(session.lines('redo'), ['rect#a created']);

  // save locks.
  assertEquals(session.lines('save saved.svg'), ['saved to saved.svg (1 elements)']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('redo'), ['error: redo not allowed after io command']);
  session.lines('create rect b 2 2 2 2');
  assertEquals(session.lines('undo'), ['rect#b removed']);

  // canvas resize locks; plain `canvas` display does not.
  assertEquals(session.lines('canvas 500 400'), ['canvas resized to 500x400']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('canvas'), ['canvas 500x400']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  session.lines('create circle c 5 5 1');
  assertEquals(session.lines('undo'), ['circle#c removed']);

  // read locks (and replaces the document).
  assertEquals(session.lines('read one.svg'), ['read one.svg (1 elements)']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('redo'), ['error: redo not allowed after io command']);
  session.lines('create circle c 5 5 1');
  assertEquals(session.lines('undo'), ['circle#c removed']);
});

test('init and read clear the previous undo/redo history', () => {
  const session = new TestSession();
  session.seedFile('one.svg', '<svg width="10" height="10"><rect id="a" x="0" y="0" width="1" height="1"/></svg>');

  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create rect old 0 0 5 5', ['rect#old created']],
    ['init 500 400', ['canvas 500x400 created']],
    ['create rect fresh 0 0 5 5', ['rect#fresh created']],
    ['undo', ['rect#fresh removed']],
    ['undo', ['error: nothing to undo']],
  ]);
  assertEqual(session.document().find('old'), undefined);
  assertEqual(session.document().countElements(), 0);

  session.replay([
    ['create rect before-read 0 0 5 5', ['rect#before-read created']],
    ['read one.svg', ['read one.svg (1 elements)']],
    ['create rect after-read 0 0 5 5', ['rect#after-read created']],
    ['undo', ['rect#after-read removed']],
    ['undo', ['error: nothing to undo']],
    // The read cleared the pre-read unit; the post-read unit can still redo.
    ['redo', ['rect#after-read created']],
  ]);
});

test('display commands never enter the undo history', () => {
  const session = startedSession();
  session.replay([
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
    ['tree', ['svg (800x600)', '└── rect#r1  x=0 y=0 w=10 h=10']],
    ['show r1', ['rect#r1  parent=svg', '  x=0 y=0 width=10 height=10']],
    ['canvas', ['canvas 800x600']],
  ]);
  assertTrue(session.lines('help').length > 1);
  // One undo removes the only edit command; tree/show/canvas/help added nothing.
  assertEquals(session.lines('undo'), ['rect#r1 removed']);
  assertEquals(session.lines('undo'), ['error: nothing to undo']);
  assertEquals(session.lines('redo'), ['rect#r1 created']);
});

test('a failed command leaves the document byte-identical (save before/after)', () => {
  const session = startedSession();
  session.replay([
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
    ['create circle c1 5 5 2 red', ['circle#c1 created']],
  ]);
  assertEquals(session.lines('save before.svg'), ['saved to before.svg (2 elements)']);

  // Locked + failed command: undo stays blocked, document unchanged.
  assertEquals(session.lines('move missing 1 1'), ['error: no such shape: missing']);
  assertEquals(session.lines('undo'), ['error: undo not allowed after io command']);
  assertEquals(session.lines('save after.svg'), ['saved to after.svg (2 elements)']);
  assertEqual(session.savedText('after.svg'), session.savedText('before.svg'));

  // The failed command did not disturb the undo stack: the 3 edit units are
  // still there in order once an edit unlocks the history.
  assertEquals(session.lines('create rect r3 1 1 1 1'), ['rect#r3 created']);
  assertEquals(session.lines('undo'), ['rect#r3 removed']);
  assertEquals(session.lines('undo'), ['circle#c1 removed']);
  assertEquals(session.lines('undo'), ['rect#r1 removed']);
  assertEquals(session.lines('undo'), ['error: nothing to undo']);
});
