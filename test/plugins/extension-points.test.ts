import { assertEqual, assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { PluginRegistrar } from '../../src/host/PluginRegistrar.ts';
import { CommandDispatcher } from '../../src/kernel/cli/CommandDispatcher.ts';
import { TreeFormatter } from '../../src/kernel/cli/TreeFormatter.ts';
import { CommandError } from '../../src/kernel/domain/CommandError.ts';
import { Container } from '../../src/kernel/domain/Container.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import type { AttributeEntry } from '../../src/kernel/domain/Shape.ts';
import type { AttributeHandler } from '../../src/kernel/extensions/AttributeHandler.ts';
import type { Command } from '../../src/kernel/extensions/Command.ts';
import { PluginContractError } from '../../src/kernel/extensions/PluginContractError.ts';
import type { ShapeProvider } from '../../src/kernel/extensions/ShapeProvider.ts';
import type { TreeDecorator } from '../../src/kernel/extensions/TreeDecorator.ts';
import { AttributeHandlerRegistry } from '../../src/kernel/registry/AttributeHandlerRegistry.ts';
import { CommandRegistry } from '../../src/kernel/registry/CommandRegistry.ts';
import { KernelRegistries } from '../../src/kernel/registry/KernelRegistries.ts';
import { ShapeFactory } from '../../src/kernel/registry/ShapeFactory.ts';
import { TreeDecoratorRegistry } from '../../src/kernel/registry/TreeDecoratorRegistry.ts';
import { TestSession } from '../integration/support/TestSession.ts';
import { createBuiltinRegistries } from '../support/builtinTestRegistries.ts';

class DummyComposite extends Container {
  constructor(id: string) {
    super(id);
  }
  override get typeName(): string {
    return 'g';
  }
  override get shapeKind(): string {
    return 'dummy';
  }
  override canUngroup(): boolean {
    return false;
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
  protected override createClone(): DummyComposite {
    return new DummyComposite(this.id);
  }
}

test('extension contracts: registries reject malformed ShapeProvider, Command, TreeDecorator, AttributeHandler', () => {
  const shapes = new ShapeFactory();
  assertThrows(
    () => shapes.register({ typeId: '', svgTag: 'x', minimumArgumentCount: 0 } as unknown as ShapeProvider),
    'ShapeProvider.typeId must be a non-empty string',
  );
  assertThrows(
    () =>
      shapes.register({
        typeId: 'bad',
        svgTag: 'bad',
        minimumArgumentCount: -1,
        create: () => new DummyComposite('x'),
        deserialize: () => new DummyComposite('x'),
      }),
    'ShapeProvider "bad" minimumArgumentCount must be a non-negative integer',
  );

  const commands = new CommandRegistry();
  assertThrows(
    () => commands.register({ name: '', syntax: 'x', description: 'x' } as unknown as Command),
    'Command.name must be a non-empty string',
  );

  const decorators = new TreeDecoratorRegistry();
  assertThrows(
    () => decorators.register({ name: 'bad', decorate: null } as unknown as TreeDecorator),
    'TreeDecorator "bad" must implement decorate(context)',
  );

  const handlers = new AttributeHandlerRegistry();
  assertThrows(
    () =>
      handlers.register({
        name: 'bad',
        handles: () => true,
        apply: null,
      } as unknown as AttributeHandler),
    'AttributeHandler "bad" must implement apply(shape, attr, value, document)',
  );

  let caught: unknown;
  try {
    handlers.register({ name: '', handles: () => false, apply: () => {} });
  } catch (error) {
    caught = error;
  }
  assertTrue(caught instanceof PluginContractError);
});

test('AttributeHandler: priority selection wins over lower priority, equal priority rejects conflict', () => {
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);

  const lowHandler: AttributeHandler = {
    name: 'low-theme',
    priority: 1,
    handles: (shape, attr) => shape.typeName === 'rect' && attr === 'theme',
    apply: (shape, _attr, value) => {
      shape.setAttribute('fill', `low:${value}`);
      return { previousValue: undefined };
    },
  };
  const highHandler: AttributeHandler = {
    name: 'high-theme',
    priority: 10,
    handles: (shape, attr) => shape.typeName === 'rect' && attr === 'theme',
    apply: (shape, _attr, value) => {
      shape.setAttribute('fill', `high:${value}`);
      return { previousValue: undefined };
    },
  };

  assertEqual(
    registrar.registerPlugin(
      {
        activate: (ctx) => {
          ctx.registerAttributeHandler(lowHandler);
          ctx.registerAttributeHandler(highHandler);
        },
      },
      { name: 'theme-plugin', contributes: { attributes: ['low-theme', 'high-theme'] } },
    ),
    true,
  );

  const session = new TestSession(registries);
  session.runAll(['init 200 100', 'create rect r1 0 0 10 10']);
  assertEquals(session.lines('set r1 theme dark'), ['rect#r1 updated: theme="dark"']);
  assertEqual(session.document().require('r1').readAttribute('fill'), 'high:dark');

  // Adding a second handler tied at priority 10 causes an explicit conflict error and zero mutation.
  const tiedHandler: AttributeHandler = {
    name: 'tied-theme',
    priority: 10,
    handles: (shape, attr) => shape.typeName === 'rect' && attr === 'theme',
    apply: (shape) => {
      shape.setAttribute('fill', 'tied');
    },
  };
  assertEqual(
    registrar.registerPlugin(
      { activate: (ctx) => ctx.registerAttributeHandler(tiedHandler) },
      { name: 'tied-plugin', contributes: { attributes: ['tied-theme'] } },
    ),
    true,
  );

  assertEquals(session.lines('set r1 theme light'), [
    'error: conflicting attribute handlers for "theme" on rect#r1: high-theme, tied-theme',
  ]);
  assertEqual(session.document().require('r1').readAttribute('fill'), 'high:dark');
});

test('AttributeHandler: partial mutation followed by throw rolls back document and undo/redo history', () => {
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);

  const crashingHandler: AttributeHandler = {
    name: 'crash-fill',
    handles: (shape, attr) => shape.typeName === 'rect' && attr === 'fill',
    apply: (shape, _attr, value, doc) => {
      // Mutate TWO shapes before crashing!
      shape.setAttribute('fill', value);
      doc.require('r2').setAttribute('stroke', 'purple');
      throw new CommandError('simulated handler crash after partial edit');
    },
  };

  assertEqual(
    registrar.registerPlugin(
      { activate: (ctx) => ctx.registerAttributeHandler(crashingHandler) },
      { name: 'crash-plugin', contributes: { attributes: ['crash-fill'] } },
    ),
    true,
  );

  const session = new TestSession(registries);
  session.runAll([
    'init 400 300',
    'create rect r1 0 0 10 10 #111',
    'create rect r2 20 20 10 10 #222',
    'move r1 5 5',
    'undo', // redo stack now holds `move r1 5 5`
  ]);
  const svgBefore = session.run('save before.svg');
  assertEqual(svgBefore, 'saved to before.svg (2 elements)');
  // Perform one edit to unlock after save, then undo so both undo & redo stacks are non-empty.
  session.runAll(['move r2 1 1', 'move r2 2 2', 'undo']);
  const treeBefore = session.lines('tree');

  // Executing the crashing handler must fail, MUST NOT fall back to default `fill`,
  // and must roll back BOTH r1 and r2 while keeping undo/redo stacks intact!
  assertEquals(session.lines('set r1 fill #ff0000'), [
    'error: simulated handler crash after partial edit',
  ]);
  assertEquals(session.lines('tree'), treeBefore);
  assertEqual(session.document().require('r1').readAttribute('fill'), '#111');
  assertEqual(session.document().require('r2').readAttribute('stroke'), undefined);

  // Redo stack must still contain `move r2 2 2`, proving history was untouched.
  assertEquals(session.lines('redo'), ['rect#r2 moved to (23,23)']);
  assertEquals(session.lines('undo'), ['rect#r2 moved back to (21,21)']);
  assertEquals(session.lines('undo'), ['rect#r2 moved back to (20,20)']);
});

test('AttributeHandler: multi-subpart update is a single atomic undo/redo unit', () => {
  const registries = createBuiltinRegistries();
  const registrar = new PluginRegistrar(registries);

  const multiPartHandler: AttributeHandler = {
    name: 'sync-style',
    handles: (shape, attr) => shape.typeName === 'rect' && attr === 'pair-color',
    read: (shape) => shape.readAttribute('fill'),
    apply: (shape, _attr, value, doc) => {
      shape.setAttribute('fill', value);
      doc.require('r2').setAttribute('fill', value);
    },
  };

  registrar.registerPlugin(
    { activate: (ctx) => ctx.registerAttributeHandler(multiPartHandler) },
    { name: 'multi-plugin', contributes: { attributes: ['sync-style'] } },
  );

  const session = new TestSession(registries);
  session.runAll([
    'init 400 300',
    'create rect r1 0 0 10 10 #111',
    'create rect r2 20 20 10 10 #222',
  ]);

  assertEquals(session.lines('set r1 pair-color #abc'), ['rect#r1 updated: pair-color="#abc"']);
  assertEqual(session.document().require('r1').readAttribute('fill'), '#abc');
  assertEqual(session.document().require('r2').readAttribute('fill'), '#abc');

  assertEquals(session.lines('undo'), ['rect#r1 updated: pair-color="#111"']);
  assertEqual(session.document().require('r1').readAttribute('fill'), '#111');
  assertEqual(session.document().require('r2').readAttribute('fill'), '#222');

  assertEquals(session.lines('redo'), ['rect#r1 updated: pair-color="#abc"']);
  assertEqual(session.document().require('r1').readAttribute('fill'), '#abc');
  assertEqual(session.document().require('r2').readAttribute('fill'), '#abc');
});

test('TreeDecorator: orders tags by priority then registration order, and leaves zero-decorator baseline untouched', () => {
  const doc = new Document(400, 200);
  const child = new DummyComposite('c1');
  doc.attach(child, doc.root);

  const emptyFormatter = new TreeFormatter(new TreeDecoratorRegistry());
  assertEquals(emptyFormatter.format(doc), 'svg (400x200)\n└── g#c1');

  const registry = new TreeDecoratorRegistry();
  // Register higher priority number (late tag) first to verify priority sorting wins over order.
  registry.register({
    name: 'late-tag',
    priority: 100,
    decorate: (ctx) => (ctx.isRoot || ctx.shape.id === 'c1' ? '*' : null),
  });
  registry.register({
    name: 'early-tag',
    priority: 10,
    decorate: (ctx) => (ctx.shape.shapeKind === 'dummy' ? '(dummy)' : null),
  });

  const decoratedFormatter = new TreeFormatter(registry);
  assertEquals(decoratedFormatter.format(doc), 'svg (400x200) *\n└── g#c1 (dummy) *');
});

test('Command extension point: empty registry starts cleanly and reports unknown commands', () => {
  const registries = new KernelRegistries();
  const session = new TestSession(registries);
  assertEquals(session.lines('help'), ['error: unknown command: help']);
  assertEquals(session.lines('init'), ['error: unknown command: init']);
  const dispatcher = new CommandDispatcher(session.editor, registries.commands);
  assertThrows(() => dispatcher.dispatch(['stats']), 'unknown command: stats');
});
