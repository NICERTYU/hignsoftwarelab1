import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertIncludes, assertThrows, assertTrue, test } from '../harness.ts';
import { BoxFillAttributeHandler } from '../../plugins/shape-box/src/BoxFillAttributeHandler.ts';
import { BoxLabelAttributeHandler } from '../../plugins/shape-box/src/BoxLabelAttributeHandler.ts';
import { BoxShape } from '../../plugins/shape-box/src/BoxShape.ts';
import { BoxShapePlugin } from '../../plugins/shape-box/src/BoxShapePlugin.ts';
import { BoxShapeProvider } from '../../plugins/shape-box/src/BoxShapeProvider.ts';
import { BoxTypeLabelDecorator } from '../../plugins/shape-box/src/BoxTypeLabelDecorator.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { Shape } from '../../src/kernel/domain/Shape.ts';
import type { AttributeEntry } from '../../src/kernel/domain/Shape.ts';
import type { ShapeCreateContext } from '../../src/kernel/extensions/ShapeProvider.ts';
import { TestSession } from '../integration/support/TestSession.ts';
import { createBuiltinRegistries } from '../support/builtinTestRegistries.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Test double shape allowing `box` plugin tests to run with ZERO dependency on `builtin-shapes`. */
class FakePartShape extends Shape {
  readonly #typeName: string;
  readonly #attrs = new Map<string, string>();
  constructor(id: string, typeName: string, initialText?: string) {
    super(id);
    this.#typeName = typeName;
    if (initialText !== undefined) {
      this.#attrs.set('text', initialText);
    }
  }
  override get typeName(): string {
    return this.#typeName;
  }
  override translate(): void {}
  override scaleGeometry(): void {}
  override geometryEntries(): readonly AttributeEntry[] {
    return [];
  }
  override treeGeometry(): string {
    return '';
  }
  override showDetailLines(): readonly string[] {
    return [];
  }
  protected override setOwnAttribute(name: string, value: string): boolean {
    if (this.#typeName === 'text' && name === 'text') {
      this.#attrs.set('text', value);
      return true;
    }
    return false;
  }
  protected override readOwnAttribute(name: string): string | undefined {
    return this.#attrs.get(name);
  }
  protected override createClone(): FakePartShape {
    return new FakePartShape(this.id, this.#typeName, this.#attrs.get('text'));
  }
}

function makeStubCreateContext(): ShapeCreateContext {
  return {
    hasShapeType: (type) => type === 'rect' || type === 'text',
    createShape: (type, id, args) => {
      if (type === 'rect') {
        const rect = new FakePartShape(id, 'rect');
        if (args[4] !== undefined) {
          rect.setAttribute('fill', args[4]);
        }
        return rect;
      }
      if (type === 'text') {
        return new FakePartShape(id, 'text', args[2] ?? '');
      }
      throw new Error(`unexpected type: ${type}`);
    },
  };
}

function makeBoxSession(options?: Readonly<Record<string, unknown>>): TestSession {
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);
  assertEqual(
    registrar.registerPlugin(new BoxShapePlugin(), BoxShapePlugin.MANIFEST, options),
    true,
  );
  return new TestSession(registries);
}

test('box (isolated with test doubles): builds composite subtree, handles fill/label and decorates (box)', () => {
  const provider = new BoxShapeProvider('#f0f0f0');
  const box = provider.create('n1', ['120', '100', '160', '60', '开始'], makeStubCreateContext());
  assertTrue(box instanceof BoxShape);
  assertEqual(box.typeName, 'g');
  assertEqual(box.shapeKind, 'box');
  assertEqual(box.canUngroup(), false);
  assertEquals(box.extraSvgAttributes(), [['data-kind', 'box']]);
  assertEquals(
    box.children.map((c) => c.id),
    ['n1-rect', 'n1-label'],
  );
  assertEqual(box.readBoxFill(), '#f0f0f0');
  assertEqual(box.readBoxLabel(), '开始');

  const doc = new Document();
  doc.attach(box, doc.root);

  const fillHandler = new BoxFillAttributeHandler();
  assertEqual(fillHandler.handles(box, 'fill', doc), true);
  assertEqual(fillHandler.handles(box, 'label', doc), false);
  const fillResult = fillHandler.apply(box, 'fill', '#f5a623', doc);
  assertEqual(fillResult.previousValue, '#f0f0f0');
  assertEqual(box.readBoxFill(), '#f5a623');

  const labelHandler = new BoxLabelAttributeHandler();
  assertEqual(labelHandler.handles(box, 'label', doc), true);
  const labelResult = labelHandler.apply(box, 'label', '处理数据 v2', doc);
  assertEqual(labelResult.previousValue, '开始');
  assertEqual(box.readBoxLabel(), '处理数据 v2');

  const decorator = new BoxTypeLabelDecorator();
  assertEqual(decorator.decorate({ document: doc, shape: box, isRoot: false }), '(box)');
  assertEqual(decorator.decorate({ document: doc, shape: doc.root, isRoot: true }), null);
});

test('box (integration): §6.1 Version B flowchart session, set fill/label undo/redo, move, nesting, ungroup rejection', () => {
  const session = makeBoxSession();
  session.replay([
    ['init 800 600', ['canvas 800x600 created']],
    ['create g flowchart', ['g#flowchart created']],
    ['create box n1 120 100 160 60 "开始" in flowchart', ['g#n1 created in g#flowchart']],
    ['create box n2 520 100 160 60 "处理数据" in flowchart', ['g#n2 created in g#flowchart']],
    [
      'create line arrow1 280 130 520 130 black in flowchart',
      ['line#arrow1 created in g#flowchart'],
    ],
  ]);

  // Semantic attribute handlers (`fill` -> n1-rect, `label` -> n2-label) with single-unit undo/redo
  assertEquals(session.lines('set n1 fill #4a90d9'), ['g#n1 updated: fill="#4a90d9"']);
  assertEqual(session.document().require('n1-rect').readAttribute('fill'), '#4a90d9');
  assertEquals(session.lines('undo'), ['g#n1 updated: fill removed']);
  assertEqual(session.document().require('n1-rect').readAttribute('fill'), undefined);
  assertEquals(session.lines('redo'), ['g#n1 updated: fill="#4a90d9"']);

  assertEquals(session.lines('set n2 fill #f5a623'), ['g#n2 updated: fill="#f5a623"']);
  assertEquals(session.lines('set n2 label "处理数据 v2"'), ['g#n2 updated: label="处理数据 v2"']);
  assertEqual(session.document().require('n2-label').readAttribute('text'), '处理数据 v2');
  assertEquals(session.lines('undo'), ['g#n2 updated: label="处理数据"']);
  assertEqual(session.document().require('n2-label').readAttribute('text'), '处理数据');
  assertEquals(session.lines('redo'), ['g#n2 updated: label="处理数据 v2"']);

  // `tree` includes `(box)` label on box container rows and exact child coordinates
  assertEquals(session.lines('tree'), [
    'svg (800x600)',
    '└── g#flowchart',
    '    ├── g#n1 (box)',
    '    │   ├── rect#n1-rect   x=120 y=100 w=160 h=60 fill=#4a90d9',
    '    │   └── text#n1-label  (140,135) "开始"',
    '    ├── g#n2 (box)',
    '    │   ├── rect#n2-rect   x=520 y=100 w=160 h=60 fill=#f5a623',
    '    │   └── text#n2-label  (540,135) "处理数据 v2"',
    '    └── line#arrow1  (280,130) -> (520,130) stroke=black',
  ]);

  // Move whole box moves both rect & text subparts together
  assertEquals(session.lines('move n2 0 100'), ['g#n2 moved by (0,100)']);
  assertEqual(session.document().require('n2-rect').readAttribute('y'), '200');
  assertEqual(session.document().require('n2-label').readAttribute('y'), '235');
  assertEquals(session.lines('undo'), ['g#n2 moved back by (0,-100)']);

  // Can nest additional shapes inside a box (and delete non-required children)
  assertEquals(
    session.lines('create circle badge 130 110 5 red in n1'),
    ['circle#badge created in g#n1'],
  );
  assertEquals(session.lines('delete badge'), ['circle#badge deleted']);

  // Ungroup rejects composite box
  assertEquals(session.lines('ungroup n1'), ['error: cannot ungroup composite shape: n1']);

  // Normal rect still rejects unknown `label` attribute
  assertEquals(session.lines('set n1-rect label "nope"'), ['error: unknown attribute: label']);

  // Serialization writes `data-kind="box"`
  assertEquals(session.lines('save flow-box.svg'), ['saved to flow-box.svg (8 elements)']);
  const saved = session.savedText('flow-box.svg');
  assertIncludes(saved, '<g id="n1" data-kind="box">');
  assertIncludes(saved, '<g id="n2" data-kind="box">');

  // Read back WITH box plugin loaded -> preserves BoxShape semantics
  assertEquals(session.lines('read flow-box.svg'), ['read flow-box.svg (8 elements)']);
  assertTrue(session.document().require('n1') instanceof BoxShape);
  assertEquals(session.lines('set n1 label "读回成功"'), ['g#n1 updated: label="读回成功"']);

  // Read back WITHOUT box plugin loaded -> degrades cleanly to plain `g`
  const plainSession = new TestSession();
  plainSession.seedFile('flow-box.svg', saved);
  assertEquals(plainSession.lines('read flow-box.svg'), ['read flow-box.svg (8 elements)']);
  assertEqual(plainSession.document().require('n1').shapeKind, 'g');
  assertEquals(plainSession.lines('set n1 label "fail"'), ['error: unknown attribute: label']);
  assertEquals(
    plainSession.lines('ungroup n1'),
    ['g#n1 ungrouped (2 children promoted)'],
  );
});

test('box (boundaries): subtree id collision, required subpart removal protection, and malformed box read rejection', () => {
  const session = makeBoxSession();
  session.runAll([
    'init 800 600',
    'create rect n1-rect 0 0 10 10',
  ]);

  // Subtree id collision (`n1-rect` already exists) fails atomically without leaving `n1` or `n1-label`
  assertEquals(
    session.lines('create box n1 120 100 160 60 "冲突"'),
    ['error: id already exists: n1-rect'],
  );
  assertEqual(session.document().find('n1'), undefined);
  assertEqual(session.document().find('n1-label'), undefined);
  assertEqual(session.document().countElements(), 1);

  // Create valid box `b1` and verify required subpart protection across delete/addto/group
  assertEquals(session.lines('create box b1 10 10 100 50 "主框"'), ['g#b1 created']);
  assertEquals(session.lines('create g other'), ['g#other created']);
  assertEquals(
    session.lines('delete b1-rect'),
    ['error: cannot detach required part "b1-rect" from composite shape: b1'],
  );
  assertEquals(
    session.lines('delete b1-label'),
    ['error: cannot detach required part "b1-label" from composite shape: b1'],
  );
  assertEquals(
    session.lines('addto other b1-rect'),
    ['error: cannot detach required part "b1-rect" from composite shape: b1'],
  );
  assertEquals(
    session.lines('group stolen b1-label n1-rect'),
    ['error: cannot detach required part "b1-label" from composite shape: b1'],
  );
  // Stolen group was rolled back completely; deleting the whole `b1` container is still allowed!
  assertEqual(session.document().find('stolen'), undefined);
  assertEquals(session.lines('delete b1'), ['g#b1 deleted']);
  assertEquals(session.lines('undo'), ['g#b1 restored into svg']);

  // Malformed box SVG read (missing label, wrong part type, duplicate id) rejects read and preserves doc
  const beforeTree = session.lines('tree');
  session.seedFile(
    'missing-label.svg',
    '<svg width="200" height="100"><g id="x" data-kind="box"><rect id="x-rect" x="0" y="0" width="10" height="10"/></g></svg>',
  );
  session.seedFile(
    'wrong-type.svg',
    '<svg width="200" height="100"><g id="x" data-kind="box"><circle id="x-rect" cx="0" cy="0" r="5"/><text id="x-label" x="1" y="1">hi</text></g></svg>',
  );
  session.seedFile(
    'dup-id.svg',
    '<svg width="200" height="100"><g id="x" data-kind="box"><rect id="x-rect" x="0" y="0" width="10" height="10"/><text id="x-label" x="1" y="1">hi</text></g><rect id="x-rect" x="0" y="0" width="1" height="1"/></svg>',
  );

  assertIncludes(session.run('read missing-label.svg'), 'error: invalid svg: invalid box "x": missing required part "x-label"');
  assertEquals(session.lines('tree'), beforeTree);
  assertIncludes(session.run('read wrong-type.svg'), 'error: invalid svg: invalid box "x": required part "x-rect" must be <rect>');
  assertEquals(session.lines('tree'), beforeTree);
  assertEquals(session.lines('read dup-id.svg'), ['error: id already exists: x-rect']);
  assertEquals(session.lines('tree'), beforeTree);
});

test('box (Mode B config loading via bare package @svgframe/plugin-shape-box)', async () => {
  const tmpDir = join(REPO_ROOT, 'test', '.tmp', 'box-mode-b');
  rmSync(tmpDir, { recursive: true, force: true });
  mkdirSync(tmpDir, { recursive: true });
  const cfgPath = join(tmpDir, 'box-only.config.json');
  writeFileSync(
    cfgPath,
    JSON.stringify({
      plugins: [
        { module: '../../../plugins/command-stats' },
        { module: '@svgframe/plugin-shape-box' },
      ],
    }),
    'utf8',
  );

  const runtime = await new CliApp().createRuntime({ configPath: cfgPath });
  assertEquals(runtime.startupErrors, []);
  assertEqual(runtime.dispatcher.dispatch(['init', '800', '600']), 'canvas 800x600 created');
  assertEqual(
    runtime.dispatcher.dispatch(['create', 'box', 'n1', '120', '100', '160', '60', '开始']),
    'g#n1 created',
  );
  assertEqual(
    runtime.dispatcher.dispatch(['stats']),
    'rect: 1  text: 1  (total 2, containers 1)',
  );
  assertIncludes(runtime.dispatcher.dispatch(['tree']), 'g#n1 (box)');
});
