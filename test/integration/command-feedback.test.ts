import { assertEquals, test } from '../harness.ts';
import { TestSession } from './support/TestSession.ts';
import type { ScriptLine } from './support/TestSession.ts';

/**
 * Success / undo / redo feedback for every editing command, end-to-end
 * (request document §2 "成功反馈", design contracts §5.1 and §5.2).
 *
 * Each case starts from a fresh `init`, runs the edit, then asserts the exact
 * success message, the exact undo message and (for representative commands)
 * that redo repeats the success message.
 */

function startedSession(): TestSession {
  const session = new TestSession();
  assertEquals(session.lines('init 800 600'), ['canvas 800x600 created']);
  return session;
}

function replayOnFreshSession(script: readonly ScriptLine[]): void {
  startedSession().replay(script);
}

test('feedback: create / delete undo and redo messages', () => {
  replayOnFreshSession([
    ['create rect r 0 0 1 1', ['rect#r created']],
    ['undo', ['rect#r removed']],
    ['redo', ['rect#r created']],
    ['delete r', ['rect#r deleted']],
    ['undo', ['rect#r restored into svg']],
    ['redo', ['rect#r deleted']],
  ]);

  replayOnFreshSession([
    ['create g outer', ['g#outer created']],
    ['create rect r 0 0 1 1 in outer', ['rect#r created in g#outer']],
    ['delete r', ['rect#r deleted']],
    ['undo', ['rect#r restored into g#outer']],
  ]);
});

test('feedback: move leaf vs container and undo/redo', () => {
  replayOnFreshSession([
    ['create rect r 0 0 10 10', ['rect#r created']],
    ['move r 5 5', ['rect#r moved to (5,5)']],
    ['undo', ['rect#r moved back to (0,0)']],
    ['redo', ['rect#r moved to (5,5)']],
  ]);
  // line reports its first endpoint, text reports its anchor.
  replayOnFreshSession([
    ['create line l 10 20 30 40', ['line#l created']],
    ['move l -5 5', ['line#l moved to (5,25)']],
    ['undo', ['line#l moved back to (10,20)']],
  ]);
  replayOnFreshSession([
    ['create g g', ['g#g created']],
    ['create rect r 0 0 1 1 in g', ['rect#r created in g#g']],
    ['move g 2 3', ['g#g moved by (2,3)']],
    ['undo', ['g#g moved back by (-2,-3)']],
    ['redo', ['g#g moved by (2,3)']],
  ]);
});

test('feedback: scale success/undo messages (reciprocal factor, number formatting)', () => {
  replayOnFreshSession([
    ['create rect r 10 10 20 20', ['rect#r created']],
    ['scale r 2', ['rect#r scaled by 2']],
    ['undo', ['rect#r scaled back by 0.5']],
    ['redo', ['rect#r scaled by 2']],
  ]);
  replayOnFreshSession([
    ['create rect r 10 10 20 20', ['rect#r created']],
    ['scale r 0.5', ['rect#r scaled by 0.5']],
    ['undo', ['rect#r scaled back by 2']],
  ]);
  replayOnFreshSession([
    ['create rect r 10 10 20 20', ['rect#r created']],
    ['scale r 3', ['rect#r scaled by 3']],
    ['undo', ['rect#r scaled back by 0.333333']],
  ]);
});

test('feedback: set (existing value, removed presentation attribute, text payload)', () => {
  replayOnFreshSession([
    ['create text t 1 2 "a"', ['text#t created']],
    ['set t text "b"', ['text#t updated: text="b"']],
    ['undo', ['text#t updated: text="a"']],
    ['redo', ['text#t updated: text="b"']],
  ]);
  // Setting a presentation attribute that did not exist reports `<attr> removed` on undo.
  replayOnFreshSession([
    ['create text t 1 2 "a"', ['text#t created']],
    ['set t fill red', ['text#t updated: fill="red"']],
    ['undo', ['text#t updated: fill removed']],
    ['redo', ['text#t updated: fill="red"']],
  ]);
  // Values with spaces/quotes are quoted and escaped with TextFormat.quote.
  replayOnFreshSession([
    ['create text t 1 2 "a"', ['text#t created']],
    ['set t text "x \\"y\\" z"', ['text#t updated: text="x \\"y\\" z"']],
    ['undo', ['text#t updated: text="a"']],
  ]);
});

test('feedback: group / ungroup (child wording, undo messages)', () => {
  replayOnFreshSession([
    ['create rect r1 0 0 1 1', ['rect#r1 created']],
    ['create rect r2 0 0 1 1', ['rect#r2 created']],
    ['group g r1 r2', ['g#g created with 2 children']],
    ['undo', ['g#g grouping undone']],
    ['redo', ['g#g created with 2 children']],
  ]);
  replayOnFreshSession([
    ['create rect r1 0 0 1 1', ['rect#r1 created']],
    ['group g r1', ['g#g created with 1 child']],
    ['undo', ['g#g grouping undone']],
  ]);
  replayOnFreshSession([
    ['create g outer', ['g#outer created']],
    ['create g inner in outer', ['g#inner created in g#outer']],
    ['create rect leaf 1 1 1 1 in inner', ['rect#leaf created in g#inner']],
    ['ungroup inner', ['g#inner ungrouped (1 child promoted)']],
    ['undo', ['g#inner regrouped']],
    ['redo', ['g#inner ungrouped (1 child promoted)']],
  ]);
});

test('feedback: addto / front / back', () => {
  replayOnFreshSession([
    ['create g g', ['g#g created']],
    ['create rect r 0 0 1 1', ['rect#r created']],
    ['addto g r', ['rect#r added to g#g']],
    ['undo', ['rect#r restored into svg']],
    ['redo', ['rect#r added to g#g']],
  ]);
  // Undo reports the nested previous parent, not the canvas.
  replayOnFreshSession([
    ['create g outer', ['g#outer created']],
    ['create rect r 0 0 1 1 in outer', ['rect#r created in g#outer']],
    ['create g g', ['g#g created']],
    ['addto g r', ['rect#r added to g#g']],
    ['undo', ['rect#r restored into g#outer']],
  ]);
  replayOnFreshSession([
    ['create rect r1 0 0 1 1', ['rect#r1 created']],
    ['create rect r2 0 0 1 1', ['rect#r2 created']],
    ['front r1', ['rect#r1 moved to front']],
    ['undo', ['rect#r1 z-order restored']],
    ['back r2', ['rect#r2 moved to back']],
    ['undo', ['rect#r2 z-order restored']],
  ]);
});

test('feedback: init / save / canvas success messages and argumentless save', () => {
  const session = new TestSession();
  session.seedFile('one.svg', '<svg width="10" height="20"><rect id="a" x="0" y="0" width="1" height="1"/></svg>');
  session.replay([
    ['init', ['canvas 800x600 created']],
    ['canvas', ['canvas 800x600']],
    ['canvas 1024 768', ['canvas resized to 1024x768']],
    ['canvas', ['canvas 1024x768']],
    ['save needs-path.svg', ['saved to needs-path.svg (0 elements)']],
    ['read one.svg', ['read one.svg (1 elements)']],
    ['save', ['saved to one.svg (1 elements)']],
  ]);
  // After init (never read), save without a path is an error.
  session.replay([
    ['init', ['canvas 800x600 created']],
    ['save', ["error: no file path: use 'save <file.svg>'"]],
  ]);
});
