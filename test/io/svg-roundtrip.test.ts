import { readFileSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, test } from '../harness.ts';
import type { Container } from '../../src/kernel/domain/Container.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { createBuiltinShapeFactory } from '../support/builtinTestRegistries.ts';
import type { Shape } from '../../src/kernel/domain/Shape.ts';
import { FileSystemGateway } from '../../src/kernel/io/FileSystemGateway.ts';
import { SvgParser } from '../../src/kernel/io/SvgParser.ts';
import { SvgWriter } from '../../src/kernel/io/SvgWriter.ts';

const OTHER_SVG = fileURLToPath(new URL('../../examples/other.svg', import.meta.url));
const tempRoot = fileURLToPath(new URL('../.tmp/io/', import.meta.url));

const OTHER_SVG_WRITTEN =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">\n' +
  '  <rect id="rect1" x="0" y="0" width="400" height="300" fill="#ffffff"/>\n' +
  '  <text id="t1" x="10" y="290">imported</text>\n' +
  '  <circle id="c1" cx="50" cy="50" r="10"/>\n' +
  '  <g id="g1">\n' +
  '    <rect id="r2" x="0" y="0" width="10" height="10"/>\n' +
  '    <circle id="c2" cx="5" cy="5" r="2"/>\n' +
  '  </g>\n' +
  '  <ellipse id="e1" cx="1" cy="2" rx="3" ry="4"/>\n' +
  '</svg>\n';

function buildDocument(): Document {
  const factory = createBuiltinShapeFactory();
  const document = new Document(400, 200);

  const flow = factory.create('g', 'flow', []).shape;
  document.attach(flow, document.root);
  const group = flow as Container;

  const start = factory.create('rect', 'start', ['30', '70', '120', '60']).shape;
  start.setAttribute('fill', '#4a90d9');
  document.attach(start, group);

  const label = factory.create('text', 'start-label', ['40', '100', 'a < b & c']).shape;
  document.attach(label, group);

  const edge = factory.create('line', 'edge', ['150', '100', '250', '100']).shape;
  edge.setAttribute('stroke', 'black');
  document.attach(edge, group);

  const end = factory.create('rect', 'end', ['250', '70', '120', '60']).shape;
  end.setAttribute('fill', '#f5a623');
  end.setAttribute('stroke-width', '1.5');
  document.attach(end, group);
  return document;
}

function summarize(shape: Shape): string {
  const geometry = shape.geometryEntries().map(([name, value]) => `${name}=${value}`).join(';');
  const presentation = shape.presentationEntries.map(([name, value]) => `${name}=${value}`).join(';');
  const text = shape.readAttribute('text');
  const own = text === undefined ? '' : `text=${text}`;
  const children = shape.isContainer
    ? (shape as Container).children.map((child) => summarize(child)).join(',')
    : '';
  return `${shape.typeName}#${shape.id}[${geometry}|${presentation}|${own}|${children}]`;
}

test('read(other.svg) -> save matches the hand-written canonical SVG', () => {
  const factory = createBuiltinShapeFactory();
  const parsed = new SvgParser(factory).parse(readFileSync(OTHER_SVG, 'utf8'), 'other.svg');
  assertEquals(new SvgWriter().serialize(parsed.document), OTHER_SVG_WRITTEN);
});

test('save -> read -> save of other.svg is stable (ids already assigned)', () => {
  const parser = new SvgParser(createBuiltinShapeFactory());
  const writer = new SvgWriter();
  const firstParse = parser.parse(readFileSync(OTHER_SVG, 'utf8'), 'other.svg');
  const firstSave = writer.serialize(firstParse.document);
  const secondParse = parser.parse(firstSave, 'other.svg');
  assertEquals(secondParse.warnings, []);
  const secondSave = writer.serialize(secondParse.document);
  assertEqual(secondSave, firstSave);
});

test('a document built through the factory survives save -> read -> save byte for byte', () => {
  const parser = new SvgParser(createBuiltinShapeFactory());
  const writer = new SvgWriter();
  const document = buildDocument();
  const saved = writer.serialize(document);
  const reloadedParsed = parser.parse(saved, 'rebuilt.svg');
  const reloaded = reloadedParsed.document;
  assertEquals(reloadedParsed.warnings, []);
  assertEqual(reloaded.width, 400);
  assertEqual(reloaded.height, 200);
  assertEqual(reloaded.countElements(), 5);
  assertEquals(
    reloaded.root.children.map((child) => summarize(child)),
    document.root.children.map((child) => summarize(child)),
  );
  assertEqual(writer.serialize(reloaded), saved);
});

test('text entities and escaping survive a full round trip', () => {
  const factory = createBuiltinShapeFactory();
  const parser = new SvgParser(factory);
  const writer = new SvgWriter();
  const document = new Document(100, 100);
  const text = factory.create('text', 't1', ['1', '2', 'x < y & z > w "q"']).shape;
  document.attach(text, document.root);

  const saved = writer.serialize(document);
  const reloaded = parser.parse(saved, 't.svg').document;
  assertEqual(reloaded.find('t1')?.readAttribute('text'), 'x < y & z > w "q"');
  assertEqual(writer.serialize(reloaded), saved);
});

test('pretty-printed multi-line text is trimmed and saves inline', () => {
  const parser = new SvgParser(createBuiltinShapeFactory());
  const writer = new SvgWriter();
  const source = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300">',
    '  <text id="t1" x="10" y="290">',
    '    imported',
    '  </text>',
    '</svg>',
    '',
  ].join('\n');

  const parsed = parser.parse(source, 'pretty.svg');
  const text = parsed.document.find('t1');
  assertEqual(text?.readAttribute('text'), 'imported');
  assertEqual(text?.treeGeometry(), '(10,290) "imported"');

  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300">\n' +
    '  <text id="t1" x="10" y="290">imported</text>\n' +
    '</svg>\n';
  const saved = writer.serialize(parsed.document);
  assertEquals(saved, expected);
  assertEqual(parser.parse(saved, 'pretty.svg').document.find('t1')?.readAttribute('text'), 'imported');
});

test('the file gateway + parser + writer form a working save/read pipeline', () => {
  mkdirSync(tempRoot, { recursive: true });
  const path = join(tempRoot, 'pipeline.svg');
  const gateway = new FileSystemGateway();
  const parser = new SvgParser(createBuiltinShapeFactory());
  const writer = new SvgWriter();
  try {
    gateway.writeText(path, writer.serialize(buildDocument()));
    const reloaded = parser.parse(gateway.readText(path), path);
    assertEquals(reloaded.warnings, []);
    assertEqual(reloaded.document.sourcePath, path);
    assertEqual(writer.serialize(reloaded.document), gateway.readText(path));
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
