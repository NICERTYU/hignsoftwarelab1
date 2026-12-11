import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, test } from '../harness.ts';
import { BoxShapePlugin } from '../../plugins/shape-box/src/BoxShapePlugin.ts';
import { ModifiedStarDecorator } from '../../plugins/tree-star/src/ModifiedStarDecorator.ts';
import { TreeStarPlugin } from '../../plugins/tree-star/src/TreeStarPlugin.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { Shape } from '../../src/kernel/domain/Shape.ts';
import type { AttributeEntry } from '../../src/kernel/domain/Shape.ts';
import { TestSession } from '../integration/support/TestSession.ts';
import { createBuiltinRegistries } from '../support/builtinTestRegistries.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Minimal leaf test double so `modified-star` state machine tests need zero other plugins. */
class StubShape extends Shape {
  #x: number;
  constructor(id: string, x = 0) {
    super(id);
    this.#x = x;
  }
  override get typeName(): string {
    return 'rect';
  }
  override translate(dx: number): void {
    this.#x += dx;
  }
  override scaleGeometry(): void {}
  override geometryEntries(): readonly AttributeEntry[] {
    return [['x', String(this.#x)]];
  }
  override treeGeometry(): string {
    return `x=${this.#x}`;
  }
  override showDetailLines(): readonly string[] {
    return [];
  }
  protected override setOwnAttribute(): boolean {
    return false;
  }
  protected override readOwnAttribute(): string | undefined {
    return undefined;
  }
  protected override createClone(): StubShape {
    return new StubShape(this.id, this.#x);
  }
}

test('modified-star (isolated state machine): init -> create -> save -> edit -> undo to save -> redo', () => {
  const decorator = new ModifiedStarDecorator();
  const doc = new Document(400, 300);

  // 1. init: empty baseline is clean
  decorator.handleDocumentEvent({ type: 'init', document: doc });
  assertEqual(decorator.isRootDirty, false);
  assertEqual(decorator.decorate({ document: doc, shape: doc.root, isRoot: true }), null);

  // 2. create node: newly created node & root immediately marked `*`
  const r1 = new StubShape('r1', 10);
  doc.attach(r1, doc.root);
  decorator.handleDocumentEvent({ type: 'edit', document: doc });
  assertEqual(decorator.isRootDirty, true);
  assertEqual(decorator.decorate({ document: doc, shape: doc.root, isRoot: true }), '*');
  assertEqual(decorator.decorate({ document: doc, shape: r1, isRoot: false }), '*');

  // 3. save: baseline updates, `*` clears on root and node
  decorator.handleDocumentEvent({ type: 'save', document: doc });
  assertEqual(decorator.isRootDirty, false);
  assertEqual(decorator.decorate({ document: doc, shape: doc.root, isRoot: true }), null);
  assertEqual(decorator.decorate({ document: doc, shape: r1, isRoot: false }), null);

  // 4. edit after save: node & root become dirty again
  r1.translate(20);
  decorator.handleDocumentEvent({ type: 'edit', document: doc });
  assertEqual(decorator.isRootDirty, true);
  assertEqual(decorator.decorate({ document: doc, shape: r1, isRoot: false }), '*');

  // 5. undo back to save point: content matches baseline -> `*` disappears!
  r1.translate(-20);
  decorator.handleDocumentEvent({ type: 'undo', document: doc });
  assertEqual(decorator.isRootDirty, false);
  assertEqual(decorator.decorate({ document: doc, shape: doc.root, isRoot: true }), null);
  assertEqual(decorator.decorate({ document: doc, shape: r1, isRoot: false }), null);

  // 6. redo: dirty again
  r1.translate(20);
  decorator.handleDocumentEvent({ type: 'redo', document: doc });
  assertEqual(decorator.isRootDirty, true);
  assertEqual(decorator.decorate({ document: doc, shape: r1, isRoot: false }), '*');
});

test('modified-star (instance isolation): two decorator instances never share module-level state', () => {
  const first = new ModifiedStarDecorator();
  const second = new ModifiedStarDecorator();

  const docA = new Document(100, 100);
  const docB = new Document(100, 100);
  first.handleDocumentEvent({ type: 'init', document: docA });
  second.handleDocumentEvent({ type: 'init', document: docB });

  const s1 = new StubShape('only-in-a');
  docA.attach(s1, docA.root);
  first.handleDocumentEvent({ type: 'edit', document: docA });

  assertEqual(first.isRootDirty, true);
  assertEqual(first.dirtyShapeIds.has('only-in-a'), true);
  assertEqual(second.isRootDirty, false);
  assertEqual(second.dirtyShapeIds.size, 0);
});

test('modified-star + (box) coexistence: matches §5 tree format regardless of registration order', () => {
  for (const starFirst of [false, true]) {
    const registries = createBuiltinRegistries();
    const registrar = new PluginRegistrar(registries);
    if (starFirst) {
      registrar.registerPlugin(new TreeStarPlugin(), TreeStarPlugin.MANIFEST);
      registrar.registerPlugin(new BoxShapePlugin(), BoxShapePlugin.MANIFEST);
    } else {
      registrar.registerPlugin(new BoxShapePlugin(), BoxShapePlugin.MANIFEST);
      registrar.registerPlugin(new TreeStarPlugin(), TreeStarPlugin.MANIFEST);
    }

    const session = new TestSession(registries);
    session.runAll([
      'init 800 600',
      'create g flowchart',
      'create box n1 120 100 160 60 "处理数据" in flowchart',
      'create line arrow1 280 130 520 130 in flowchart',
    ]);

    // Before save, newly created box has BOTH `(box)` and `*` in deterministic order `(box) *`!
    assertEquals(session.lines('tree'), [
      'svg (800x600) *',
      '└── g#flowchart *',
      '    ├── g#n1 (box) *',
      '    │   ├── rect#n1-rect   x=120 y=100 w=160 h=60 *',
      '    │   └── text#n1-label  (140,135) "处理数据" *',
      '    └── line#arrow1  (280,130) -> (520,130) *',
    ]);

    // Save clears all `*`, leaving `(box)` intact
    assertEquals(session.lines('save flow.svg'), ['saved to flow.svg (5 elements)']);
    assertEquals(session.lines('tree'), [
      'svg (800x600)',
      '└── g#flowchart',
      '    ├── g#n1 (box)',
      '    │   ├── rect#n1-rect   x=120 y=100 w=160 h=60',
      '    │   └── text#n1-label  (140,135) "处理数据"',
      '    └── line#arrow1  (280,130) -> (520,130)',
    ]);

    // Editing `n1 fill #f5a623` marks ONLY `rect#n1-rect` and root `svg` with `*` (matching §5)!
    assertEquals(session.lines('set n1 fill #f5a623'), ['g#n1 updated: fill="#f5a623"']);
    assertEquals(session.lines('tree'), [
      'svg (800x600) *',
      '└── g#flowchart',
      '    ├── g#n1 (box)',
      '    │   ├── rect#n1-rect   x=120 y=100 w=160 h=60 fill=#f5a623 *',
      '    │   └── text#n1-label  (140,135) "处理数据"',
      '    └── line#arrow1  (280,130) -> (520,130)',
    ]);

    // Undo back to saved state removes `*` cleanly!
    assertEquals(session.lines('undo'), ['g#n1 updated: fill removed']);
    assertEquals(session.lines('tree'), [
      'svg (800x600)',
      '└── g#flowchart',
      '    ├── g#n1 (box)',
      '    │   ├── rect#n1-rect   x=120 y=100 w=160 h=60',
      '    │   └── text#n1-label  (140,135) "处理数据"',
      '    └── line#arrow1  (280,130) -> (520,130)',
    ]);
  }
});

test('modified-star (Mode A vs Mode B byte-identical coexistence with box)', async () => {
  const runtimeA = await new CliApp().createRuntime({});
  const runtimeB = await new CliApp().createRuntime({
    configPath: join(REPO_ROOT, 'plugins.config.json'),
  });
  assertEquals(runtimeA.startupErrors, []);
  assertEquals(runtimeB.startupErrors, []);

  const steps = [
    ['init', '800', '600'],
    ['create', 'g', 'flowchart'],
    ['create', 'box', 'n1', '120', '100', '160', '60', '开始', 'in', 'flowchart'],
    ['tree'],
    ['set', 'n1', 'fill', '#f5a623'],
    ['tree'],
    ['undo'],
    ['tree'],
  ];

  const outA = steps.map((tokens) => runtimeA.dispatcher.dispatch(tokens)).join('\n');
  const outB = steps.map((tokens) => runtimeB.dispatcher.dispatch(tokens)).join('\n');
  assertEqual(outA, outB);
});
