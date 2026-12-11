import type { Container } from '../../src/kernel/domain/Container.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import type { Shape } from '../../src/kernel/domain/Shape.ts';
import type { ParsedShape, ShapeFactory } from '../../src/kernel/registry/ShapeFactory.ts';
import { createBuiltinShapeFactory } from './builtinTestRegistries.ts';

/** One factory instance shared by the tests: creation is stateless. */
const FACTORY = createBuiltinShapeFactory();

export function shapeFactory(): ShapeFactory {
  return FACTORY;
}

export function createDocument(width = 800, height = 600): Document {
  return new Document(width, height);
}

/** Creates a detached shape exactly like the `create` command's factory does. */
export function buildShape(type: string, id: string, args: readonly string[] = []): ParsedShape {
  return FACTORY.create(type, id, args);
}

/** Creates and attaches one shape, optionally inside an existing container. */
export function addShape(
  document: Document,
  type: string,
  id: string,
  args: readonly string[] = [],
  parentId?: string,
): Shape {
  const parsed = FACTORY.create(type, id, args);
  const parent =
    parsed.inContainerId !== null
      ? requireContainer(document, parsed.inContainerId)
      : parentId === undefined
        ? document.root
        : requireContainer(document, parentId);
  document.attach(parsed.shape, parent);
  return parsed.shape;
}

export function requireContainer(document: Document, id: string): Container {
  const shape = document.find(id);
  if (shape === undefined || !shape.isContainer) {
    throw new Error(`fixture: no container with id ${id}`);
  }
  return shape as Container;
}

/** Ids of the direct children of a container, in document order. */
export function childIds(container: Container): string[] {
  return container.children.map((child) => child.id);
}

/** Fresh, independent document with a small drawing used by many tests. */
export function sampleDocument(): Document {
  const document = createDocument(800, 600);
  addShape(document, 'rect', 'bg', ['0', '0', '800', '600', '#ffffff']);
  addShape(document, 'text', 'title', ['20', '40', 'My Diagram']);
  addShape(document, 'circle', 'c1', ['100', '100', '20', 'red']);
  addShape(document, 'rect', 'box', ['200', '80', '60', '60', '#3366ff']);
  addShape(document, 'g', 'markers');
  addShape(document, 'circle', 'mc1', ['10', '10', '5'], 'markers');
  return document;
}
