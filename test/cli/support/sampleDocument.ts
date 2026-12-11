import type { Container } from '../../../src/kernel/domain/Container.ts';
import { Document } from '../../../src/kernel/domain/Document.ts';
import type { Shape } from '../../../src/kernel/domain/Shape.ts';
import type { ShapeFactory } from '../../../src/kernel/registry/ShapeFactory.ts';
import { createBuiltinShapeFactory } from '../../support/builtinTestRegistries.ts';

/**
 * Builds documents directly from domain shapes through the frozen
 * `ShapeFactory` API (no io involved), as the CLI tests need real labels,
 * geometry summaries and presentation attributes.
 */

function addShape(
  factory: ShapeFactory,
  document: Document,
  type: string,
  id: string,
  args: readonly string[],
  parent: Container,
): Shape {
  const parsed = factory.create(type, id, args);
  document.attach(parsed.shape, parent);
  return parsed.shape;
}

/** The `tree`/`show` sample of design contract §6. */
export function buildSampleDocument(): Document {
  const factory = createBuiltinShapeFactory();
  const document = new Document(800, 600);
  addShape(factory, document, 'rect', 'bg', ['0', '0', '800', '600', '#ffffff'], document.root);
  addShape(factory, document, 'text', 'title', ['20', '40', 'My Diagram'], document.root);
  const markers = addShape(factory, document, 'g', 'markers', [], document.root) as Container;
  addShape(factory, document, 'circle', 'c1', ['100', '100', '20', 'red'], markers);
  addShape(factory, document, 'rect', 'box', ['200', '80', '60', '60', '#3366ff'], markers);
  return document;
}

/** The two-node flowchart of the requirements §6.1 (nested containers). */
export function buildFlowchartDocument(): Document {
  const factory = createBuiltinShapeFactory();
  const document = new Document(800, 600);
  const flowchart = addShape(factory, document, 'g', 'flowchart', [], document.root) as Container;
  const node1 = addShape(factory, document, 'g', 'node1', [], flowchart) as Container;
  addShape(factory, document, 'rect', 'start', ['120', '100', '160', '60', '#4a90d9'], node1);
  addShape(factory, document, 'text', 'start-label', ['155', '135', '开始'], node1);
  addShape(factory, document, 'line', 'arrow1', ['280', '130', '520', '130', 'black'], flowchart);
  return document;
}
