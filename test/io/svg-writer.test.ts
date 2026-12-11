import { assertEquals, test } from '../harness.ts';
import type { Container } from '../../src/kernel/domain/Container.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { createBuiltinShapeFactory } from '../support/builtinTestRegistries.ts';
import type { Shape } from '../../src/kernel/domain/Shape.ts';
import { SvgWriter } from '../../src/kernel/io/SvgWriter.ts';

const factory = createBuiltinShapeFactory();
const writer = new SvgWriter();

/** Creates a detached shape through the public factory. */
function shape(type: string, id: string, args: readonly string[] = []): Shape {
  return factory.create(type, id, args).shape;
}

function attach(document: Document, parent: Container, child: Shape): void {
  document.attach(child, parent);
}

function documentWithAllTypes(): Document {
  const document = new Document(400, 200);
  const flow = shape('g', 'flow');
  attach(document, document.root, flow);
  const group = flow as Container;

  const start = shape('rect', 'start', ['30', '70', '120', '60']);
  start.setAttribute('fill', '#4a90d9');
  attach(document, group, start);

  const edge = shape('line', 'edge', ['150', '100', '250', '100']);
  edge.setAttribute('stroke', 'black');
  attach(document, group, edge);

  const end = shape('rect', 'end', ['250', '70', '120', '60']);
  end.setAttribute('fill', '#f5a623');
  attach(document, group, end);
  return document;
}

test('SvgWriter serialises the canonical document format byte for byte', () => {
  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200">\n' +
    '  <g id="flow">\n' +
    '    <rect id="start" x="30" y="70" width="120" height="60" fill="#4a90d9"/>\n' +
    '    <line id="edge" x1="150" y1="100" x2="250" y2="100" stroke="black"/>\n' +
    '    <rect id="end" x="250" y="70" width="120" height="60" fill="#f5a623"/>\n' +
    '  </g>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(documentWithAllTypes()), expected);
});

test('SvgWriter self-closes leaves and empty groups', () => {
  const document = new Document(800, 600);
  attach(document, document.root, shape('g', 'scene'));
  attach(document, document.root, shape('circle', 'c1', ['100', '100', '20']));
  attach(document, document.root, shape('ellipse', 'e1', ['1', '2', '3', '4']));
  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">\n' +
    '  <g id="scene"/>\n' +
    '  <circle id="c1" cx="100" cy="100" r="20"/>\n' +
    '  <ellipse id="e1" cx="1" cy="2" rx="3" ry="4"/>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter nests groups with two-space indentation', () => {
  const document = new Document(100, 50);
  const outer = shape('g', 'outer');
  attach(document, document.root, outer);
  const inner = shape('g', 'inner');
  attach(document, outer as Container, inner);
  attach(document, inner as Container, shape('circle', 'c1', ['1', '2', '3']));

  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50" viewBox="0 0 100 50">\n' +
    '  <g id="outer">\n' +
    '    <g id="inner">\n' +
    '      <circle id="c1" cx="1" cy="2" r="3"/>\n' +
    '    </g>\n' +
    '  </g>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter orders attributes id, geometry, then presentation', () => {
  const document = new Document(100, 100);
  const rect = shape('rect', 'r1', ['1', '2', '3', '4']);
  rect.setAttribute('stroke', 'black');
  rect.setAttribute('fill', '#fff');
  rect.setAttribute('stroke-width', '2');
  attach(document, document.root, rect);

  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">\n' +
    '  <rect id="r1" x="1" y="2" width="3" height="4" fill="#fff" stroke="black" stroke-width="2"/>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter writes text content between the tags and escapes it', () => {
  const document = new Document(200, 100);
  const text = shape('text', 't1', ['20', '40', 'a < b & c > d "q"']);
  text.setAttribute('fill', 'white');
  attach(document, document.root, text);

  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100" viewBox="0 0 200 100">\n' +
    '  <text id="t1" x="20" y="40" fill="white">a &lt; b &amp; c &gt; d "q"</text>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter keeps an empty text payload as an explicit open/close pair', () => {
  const document = new Document(100, 100);
  attach(document, document.root, shape('text', 't1', ['1', '2', '']));
  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">\n' +
    '  <text id="t1" x="1" y="2"></text>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter escapes attribute values', () => {
  const document = new Document(100, 100);
  const rect = shape('rect', 'r1', ['0', '0', '1', '1']);
  rect.setAttribute('fill', 'a&b<c"d');
  attach(document, document.root, rect);
  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">\n' +
    '  <rect id="r1" x="0" y="0" width="1" height="1" fill="a&amp;b&lt;c&quot;d"/>\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter formats fractional canvas sizes with NumberFormat', () => {
  const document = new Document(800.5, 600.25);
  const expected =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<svg xmlns="http://www.w3.org/2000/svg" width="800.5" height="600.25" viewBox="0 0 800.5 600.25">\n' +
    '</svg>\n';
  assertEquals(writer.serialize(document), expected);
});

test('SvgWriter serialises an empty document as an empty svg root', () => {
  assertEquals(
    writer.serialize(new Document(800, 600)),
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">\n' +
      '</svg>\n',
  );
});
