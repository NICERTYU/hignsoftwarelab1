import { assertEqual, assertEquals, assertIncludes, assertNotIncludes, assertTrue, test } from '../harness.ts';
import { readSourceFiles } from './support/sourceFiles.ts';
import { TestSession } from './support/TestSession.ts';

/**
 * Error-message conformance matrix for request document §4.2
 * (`phase_cli_1.md` lines 232-246) plus the error-precedence rules of the
 * frozen design contracts (§4.6/§5.3/§5.4).
 *
 * Every documented §4.2 message is triggered exactly once in a single session
 * and compared literally (case, punctuation and the one space after `error:`).
 */

const NO_DOCUMENT = "no document. use 'init' or 'read' first";

test('spec §4.2 error matrix: every documented message appears exactly once', () => {
  const session = new TestSession();
  session.gateway.unwritable.add('locked.svg');

  // A valid drawing with a container nesting (g2 inside g1) and a leaf (start).
  session.runAll([
    'init 800 600',
    'create rect r1 10 20 100 50 #eee',
    'create rect start 0 0 10 10',
    'create g g1',
    'create g g2 in g1',
  ]);

  // One command per documented failure mode, in spec table order.
  session.runAll([
    'create rect r1 1 2 3 4', // id already exists
    'move r9 1 1', // no such shape
    'create rect x1 0 0 1 1 in node9', // no such container (in target)
    'create rect x2 0 0 1 1 in start', // not a container (in target)
    'create hexagon h1 0 0', // unknown shape type
    'group bad g1 g2', // cannot group container into descendant
    'ungroup g1', // cannot ungroup top-level container
    'scale r1 0', // scale factor must be positive
    'read missing.svg', // cannot read file
    'save locked.svg', // cannot write file
  ]);

  // The "no document" error needs a pristine editor.
  const fresh = new TestSession();
  fresh.run('tree');

  const printed = [...session.outputLines, ...fresh.outputLines];
  const expected = [
    'id already exists: r1',
    'no such shape: r9',
    'no such container: node9',
    'not a container: start',
    'unknown shape type: hexagon (is the plugin loaded?)',
    'cannot group a container into its own descendant: g1',
    'cannot ungroup top-level container: g1',
    'scale factor must be positive',
    'cannot read file: missing.svg',
    'cannot write file: locked.svg',
    NO_DOCUMENT,
  ];
  for (const message of expected) {
    const line = `error: ${message}`;
    assertEqual(
      printed.filter((entry) => entry === line).length,
      1,
      `expected exactly one ${JSON.stringify(line)} in ${JSON.stringify(printed)}`,
    );
  }

  // Formatting rule: one line per error, unified `error: ` prefix, stdout shape.
  for (const line of printed) {
    if (line.startsWith('error:')) {
      assertTrue(line.startsWith('error: '), `malformed error prefix: ${JSON.stringify(line)}`);
      assertTrue(!line.startsWith('error:  '), `double space after error:: ${JSON.stringify(line)}`);
      assertTrue(!line.includes('\nerror:'), 'errors must be one per line');
    }
  }
});

test('spec §4.2: `cannot ungroup composite shape` is unreachable in Phase 1 (box is plugin-phase)', () => {
  const session = new TestSession();
  assertEquals(
    session.lines('init 800 600'),
    ['canvas 800x600 created'],
  );

  // `box` (the only composite-with-owner type in the request document) is not
  // a kernel type yet: it must be rejected as an unknown shape type.
  assertEquals(
    session.lines('create box n1 120 100 160 60 "开始"'),
    ['error: unknown shape type: box (is the plugin loaded?)'],
  );

  // A nested plain `g` is ungroupable, so the composite-only rejection never
  // fires: no command can reach that message in this phase.
  assertEquals(session.lines('create g outer'), ['g#outer created']);
  assertEquals(session.lines('create g inner in outer'), ['g#inner created in g#outer']);
  assertEqual(session.lines('ungroup inner')[0], 'g#inner ungrouped (0 children promoted)');

  assertNotIncludes(session.output, 'cannot ungroup composite shape');

  // No source file contains the message either: the code path does not exist.
  for (const file of readSourceFiles()) {
    assertNotIncludes(
      file.text,
      'cannot ungroup composite shape',
      `${file.relativePath} must not implement the plugin-phase composite error`,
    );
  }
});

test('error precedence: missing document is reported before argument validation', () => {
  const fresh = new TestSession();
  const documentCommands = [
    'save a b',
    'move x 1 1',
    'show x',
    'create rect a 1 2 3 4',
    'tree',
    'tree nope',
    'delete x',
    'scale x 2',
    'set x fill red',
    'group g x',
    'ungroup x',
    'addto g x',
    'front x',
    'back x',
    'undo',
    'redo',
    'canvas 1 2',
  ];
  for (const command of documentCommands) {
    assertEquals(
      fresh.lines(command),
      [`error: ${NO_DOCUMENT}`],
      `before a document, ${command} must fail with the no-document error first`,
    );
  }

  // Commands that do not need a document work / validate their own arguments.
  assertEquals(fresh.lines('bogus'), ['error: unknown command: bogus']);
  assertEquals(fresh.lines('init 1 2 3'), ['error: usage: init [w] [h]']);
  assertEquals(fresh.lines('read'), ['error: usage: read <file.svg>']);
  assertEquals(fresh.lines('help')[0], 'svg-editor commands');

  // With a document, argument-count errors surface as `usage: <syntax>`.
  assertEquals(fresh.lines('init 800 600'), ['canvas 800x600 created']);
  const usageCases: readonly (readonly [string, string])[] = [
    ['save a b', 'usage: save [file.svg]'],
    ['move r1 1', 'usage: move <id> <dx> <dy>'],
    ['show', 'usage: show <id>'],
    ['delete a b', 'usage: delete <id>'],
    ['canvas 1 2 3', 'usage: canvas [w] [h]'],
    ['group gx', 'usage: group <newId> <id1> <id2>…'],
    ['create', 'usage: create <type> <id> [params…] [in <containerId>]'],
    ['ungroup', 'usage: ungroup <gid>'],
    ['addto g', 'usage: addto <gid> <id>'],
    ['front', 'usage: front <id>'],
    ['back', 'usage: back <id>'],
    ['undo now', 'usage: undo'],
    ['redo now', 'usage: redo'],
    ['help me', 'usage: help'],
  ];
  for (const [command, message] of usageCases) {
    assertEquals(fresh.lines(command), [`error: ${message}`], `usage error for ${command}`);
  }
});

test('extension errors: NumberFormat, canvas size, attribute whitelist and failed commands are side-effect free', () => {
  const session = new TestSession();
  session.replay([
    ['init 400 300', ['canvas 400x300 created']],
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
  ]);
  const treeBefore = session.lines('tree');

  assertEquals(session.lines('init abc'), ['error: invalid number: abc']);
  assertEquals(session.lines('init 0 0'), ['error: invalid canvas size']);
  assertEquals(session.lines('canvas 0'), ['error: invalid canvas size']);
  assertEquals(session.lines('canvas 400 300'), ['canvas resized to 400x300']);
  assertEquals(session.lines('scale r1 abc'), ['error: invalid number: abc']);
  assertEquals(session.lines('scale r1 -1'), ['error: scale factor must be positive']);
  assertEquals(session.lines('move r1 abc 1'), ['error: invalid number: abc']);
  assertEquals(session.lines('set r1 x abc'), ['error: invalid number: abc']);
  assertEquals(session.lines('set r1 colour red'), ['error: unknown attribute: colour']);
  assertEquals(session.lines('set r1 fill ""'), ['error: invalid attribute value: fill']);

  // None of the failures mutated the document (canvas is still 400x300, r1 at 0,0).
  assertEquals(session.lines('canvas'), ['canvas 400x300']);
  assertEquals(session.lines('tree'), treeBefore);
  assertEquals(
    session.lines('show r1'),
    ['rect#r1  parent=svg', '  x=0 y=0 width=10 height=10'],
  );
});

test('read failures: parse errors keep the previous document, history and undo lock state', () => {
  const session = new TestSession();
  session.seedFile('dup.svg', '<svg width="10" height="10"><rect id="q1" x="0" y="0" width="1" height="1"/><circle id="q1" cx="1" cy="1" r="1"/></svg>');
  session.seedFile('bad.svg', '<svg width="10" height="10"><rect id="x"/></svg>');
  session.seedFile('unknown.svg', '<svg width="10" height="10"><polygon id="p" points="0,0"/></svg>');
  session.seedFile('wrongroot.svg', '<html/>');
  session.seedFile('truncated.svg', '<svg width="10" height="10">');

  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create rect r1 0 0 10 10', ['rect#r1 created']],
  ]);
  const treeBefore = session.lines('tree');

  const readFailures: readonly (readonly [string, string])[] = [
    ['read dup.svg', 'id already exists: q1'],
    ['read bad.svg', 'invalid svg: missing attribute "x" on rect'],
    ['read unknown.svg', 'unknown shape type: polygon (is the plugin loaded?)'],
    ['read wrongroot.svg', 'invalid svg: root element is html, expected <svg>'],
    ['read truncated.svg', 'invalid svg: unexpected end of input, expected </svg>'],
  ];
  for (const [command, message] of readFailures) {
    assertEquals(session.lines(command), [`error: ${message}`]);
    assertEquals(session.lines('tree'), treeBefore, `${command} must not change the document`);
  }

  // The failed reads neither locked nor cleared the edit history.
  assertEquals(session.lines('undo'), ['rect#r1 removed']);
  assertEquals(session.lines('undo'), ['error: nothing to undo']);
});
