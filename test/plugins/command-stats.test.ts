import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertIncludes, assertThrows, test } from '../harness.ts';
import { StatsCommand } from '../../plugins/command-stats/src/StatsCommand.ts';
import { StatsCommandPlugin } from '../../plugins/command-stats/src/StatsCommandPlugin.ts';
import { CliApp } from '../../src/host/CliApp.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import { Container } from '../../src/kernel/domain/Container.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { Shape } from '../../src/kernel/domain/Shape.ts';
import type { AttributeEntry } from '../../src/kernel/domain/Shape.ts';
import type { CommandContext, CommandEditorPort } from '../../src/kernel/extensions/Command.ts';
import { TestSession } from '../integration/support/TestSession.ts';
import { createBuiltinRegistries } from '../support/builtinTestRegistries.ts';

const REPO_ROOT = fileURLToPath(new URL('../../', import.meta.url));

/** Lightweight leaf test double so `stats` tests do not depend on `builtin-shapes`. */
class StubLeaf extends Shape {
  readonly #typeName: string;
  constructor(id: string, typeName: string) {
    super(id);
    this.#typeName = typeName;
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
  protected override setOwnAttribute(): boolean {
    return false;
  }
  protected override readOwnAttribute(): string | undefined {
    return undefined;
  }
  protected override createClone(): StubLeaf {
    return new StubLeaf(this.id, this.#typeName);
  }
}

class StubContainer extends Container {
  readonly #kind: string;
  constructor(id: string, kind = 'g') {
    super(id);
    this.#kind = kind;
  }
  override get typeName(): string {
    return 'g';
  }
  override get shapeKind(): string {
    return this.#kind;
  }
  override geometryEntries(): readonly AttributeEntry[] {
    return [];
  }
  override treeGeometry(): string {
    return '';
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
  protected override createClone(): StubContainer {
    return new StubContainer(this.id, this.#kind);
  }
}

function makeStubContext(doc: Document | null): CommandContext {
  return {
    editor: {} as CommandEditorPort,
    getDocument: () => doc,
    requireDocument: () => {
      if (doc === null) {
        throw new Error('no doc');
      }
      return doc;
    },
    formatTree: () => '',
    formatShow: () => '',
    formatHelp: () => '',
  };
}

test('stats (isolated): empty document outputs (total 0, containers 0)', () => {
  const cmd = new StatsCommand();
  assertEqual(cmd.execute([], makeStubContext(new Document())), '(total 0, containers 0)');
});

test('stats (isolated): counts leaves in first-seen DFS order and counts plain g + composite containers', () => {
  const doc = new Document();
  doc.attach(new StubLeaf('r1', 'rect'), doc.root);
  const g1 = new StubContainer('g1', 'g');
  g1.appendChild(new StubLeaf('c1', 'circle'));
  g1.appendChild(new StubLeaf('r2', 'rect'));
  const box1 = new StubContainer('n1', 'box');
  box1.appendChild(new StubLeaf('n1-rect', 'rect'));
  box1.appendChild(new StubLeaf('n1-label', 'text'));
  g1.appendChild(box1);
  doc.attach(g1, doc.root);
  doc.attach(new StubLeaf('t2', 'text'), doc.root);

  const cmd = new StatsCommand();
  assertEqual(
    cmd.execute([], makeStubContext(doc)),
    'rect: 3  circle: 1  text: 2  (total 6, containers 2)',
  );
});

test('stats (isolated): container-only document prints (total 0, containers N) and rejects extra args', () => {
  const doc = new Document();
  doc.attach(new StubContainer('g1'), doc.root);
  const cmd = new StatsCommand();
  assertEqual(cmd.execute([], makeStubContext(doc)), '(total 0, containers 1)');
  assertThrows(() => cmd.execute(['extra'], makeStubContext(doc)), 'usage: stats');
});

test('stats (integration): appears in help, does not enter undo stack, absent when disabled', async () => {
  // Without plugin: unknown command
  const disabledSession = new TestSession();
  disabledSession.run('init 400 300');
  assertEquals(disabledSession.lines('stats'), ['error: unknown command: stats']);

  // With plugin via PluginRegistrar
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);
  assertEqual(registrar.registerPlugin(new StatsCommandPlugin(), StatsCommandPlugin.MANIFEST), true);

  const session = new TestSession(registries);
  assertIncludes(session.run('help'), 'stats');
  session.runAll([
    'init 800 600',
    'create rect r1 0 0 10 10',
    'create circle c1 5 5 2',
  ]);
  assertEquals(session.lines('stats'), ['rect: 1  circle: 1  (total 2, containers 0)']);
  // Undo undoes create circle, NOT stats
  assertEquals(session.lines('undo'), ['circle#c1 removed']);
  assertEquals(session.lines('stats'), ['rect: 1  (total 1, containers 0)']);

  // Via config loader (Mode B)
  const runtime = await new CliApp().createRuntime({
    configPath: join(REPO_ROOT, 'plugins.config.json'),
  });
  assertEqual(runtime.startupErrors.length, 0);
  assertEqual(runtime.dispatcher.dispatch(['init', '100', '100']), 'canvas 100x100 created');
  assertEqual(runtime.dispatcher.dispatch(['stats']), '(total 0, containers 0)');
});
