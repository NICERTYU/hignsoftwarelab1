import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { assertEqual, assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import type { Container } from '../../src/kernel/domain/Container.ts';
import { createBuiltinShapeFactory } from '../support/builtinTestRegistries.ts';
import { SvgParser } from '../../src/kernel/io/SvgParser.ts';

const OTHER_SVG = fileURLToPath(new URL('../../examples/other.svg', import.meta.url));

function parser(): SvgParser {
  return new SvgParser(createBuiltinShapeFactory());
}

function childrenOf(container: { children: readonly { id: string }[] }): string[] {
  return container.children.map((child) => child.id);
}

test('SvgParser reads examples/other.svg, auto-assigns ids and records warnings', () => {
  const parsed = parser().parse(readFileSync(OTHER_SVG, 'utf8'), 'other.svg');
  const document = parsed.document;

  assertEqual(document.width, 400);
  assertEqual(document.height, 300);
  assertEqual(document.sourcePath, 'other.svg');
  assertEqual(document.countElements(), 7);
  assertEquals(parsed.warnings, ['assigned id rect1 to unnamed <rect>']);
  assertEquals(childrenOf(document.root), ['rect1', 't1', 'c1', 'g1', 'e1']);

  assertEqual(document.find('rect1')?.label, 'rect#rect1');
  assertEqual(document.find('rect1')?.readAttribute('fill'), '#ffffff');
  assertEqual(document.find('t1')?.readAttribute('text'), 'imported');
  assertEqual(document.find('c1')?.readAttribute('cx'), '50');

  const group = document.find('g1');
  assertTrue(group !== undefined && group.isContainer);
  assertEquals(childrenOf(group as Container), ['r2', 'c2']);
  assertEqual(document.find('e1')?.label, 'ellipse#e1');
});

test('SvgParser falls back to viewBox and then to the default canvas size', () => {
  const viewBoxOnly = parser().parse('<svg viewBox="0 0 640 480"><rect id="r1" x="0" y="0" width="1" height="1"/></svg>', 'a.svg');
  assertEqual(viewBoxOnly.document.width, 640);
  assertEqual(viewBoxOnly.document.height, 480);

  const commaViewBox = parser().parse('<svg viewBox="0,0,320,240"/>', 'a.svg');
  assertEqual(commaViewBox.document.width, 320);
  assertEqual(commaViewBox.document.height, 240);

  const defaults = parser().parse('<svg><rect id="r1" x="0" y="0" width="1" height="1"/></svg>', 'a.svg');
  assertEqual(defaults.document.width, 800);
  assertEqual(defaults.document.height, 600);

  const widthOnly = parser().parse('<svg width="400" viewBox="0 0 640 480"/>', 'a.svg');
  assertEqual(widthOnly.document.width, 400);
  assertEqual(widthOnly.document.height, 480);
});

test('SvgParser matches element names by local name (namespace insensitive)', () => {
  const parsed = parser().parse(
    `<svg:svg xmlns:svg="http://www.w3.org/2000/svg" width="100" height="50">
      <svg:rect id="r1" x="1" y="2" width="3" height="4"/>
    </svg:svg>`,
    'ns.svg',
  );
  assertEqual(parsed.document.width, 100);
  assertEquals(childrenOf(parsed.document.root), ['r1']);
});

test('SvgParser assigns auto ids per tag and skips ids taken earlier', () => {
  const parsed = parser().parse(
    `<svg width="10" height="10">
      <rect id="rect1" x="0" y="0" width="1" height="1"/>
      <rect x="0" y="0" width="1" height="1"/>
      <rect x="0" y="0" width="1" height="1"/>
      <circle cx="0" cy="0" r="1"/>
    </svg>`,
    'auto.svg',
  );
  assertEquals(childrenOf(parsed.document.root), ['rect1', 'rect2', 'rect3', 'circle1']);
  assertEquals(parsed.warnings, [
    'assigned id rect2 to unnamed <rect>',
    'assigned id rect3 to unnamed <rect>',
    'assigned id circle1 to unnamed <circle>',
  ]);
});

test('SvgParser auto ids skip explicit ids declared later in the file', () => {
  const parsed = parser().parse(
    `<svg width="10" height="10">
      <rect x="0" y="0" width="1" height="1"/>
      <rect id="rect1" x="0" y="0" width="1" height="1"/>
    </svg>`,
    'forward.svg',
  );
  assertEquals(childrenOf(parsed.document.root), ['rect2', 'rect1']);
  assertEquals(parsed.warnings, ['assigned id rect2 to unnamed <rect>']);
});

test('SvgParser reads nested groups in document order', () => {
  const parsed = parser().parse(
    `<svg width="100" height="100">
      <g id="outer">
        <rect id="a" x="0" y="0" width="1" height="1"/>
        <g id="inner">
          <circle id="b" cx="0" cy="0" r="1"/>
        </g>
      </g>
      <ellipse id="c" cx="0" cy="0" rx="1" ry="2"/>
    </svg>`,
    'nested.svg',
  );
  assertEquals(childrenOf(parsed.document.root), ['outer', 'c']);
  const outer = parsed.document.find('outer');
  assertTrue(outer !== undefined && outer.isContainer);
  assertEquals(childrenOf(outer as Container), ['a', 'inner']);
  const inner = parsed.document.find('inner');
  assertTrue(inner !== undefined && inner.isContainer);
  assertEquals(childrenOf(inner as Container), ['b']);
  assertEqual(parsed.warnings.length, 0);
});

test('SvgParser reads text content and presentation attributes', () => {
  const parsed = parser().parse(
    `<svg width="100" height="100">
      <text id="t1" x="10" y="20">Hello &amp; bye</text>
      <rect id="r1" x="0" y="0" width="5" height="6" fill="#fff" stroke="black" stroke-width="2"/>
    </svg>`,
    'text.svg',
  );
  assertEqual(parsed.document.find('t1')?.readAttribute('text'), 'Hello & bye');
  const rect = parsed.document.find('r1');
  assertEqual(rect?.readAttribute('fill'), '#fff');
  assertEqual(rect?.readAttribute('stroke'), 'black');
  assertEqual(rect?.readAttribute('stroke-width'), '2');
});

test('SvgParser trims surrounding text whitespace but keeps internal spacing', () => {
  const parsed = parser().parse(
    `<svg width="100" height="100">
      <text id="t1" x="1" y="2">
        hello   world
      </text>
      <text id="t2" x="1" y="2">   </text>
    </svg>`,
    'trim.svg',
  );
  assertEqual(parsed.document.find('t1')?.readAttribute('text'), 'hello   world');
  assertEqual(parsed.document.find('t2')?.readAttribute('text'), '');
});

test('SvgParser ignores title, desc and metadata elements', () => {
  const parsed = parser().parse(
    `<svg width="100" height="100">
      <title>ignored title</title>
      <desc>ignored description</desc>
      <metadata>ignored metadata</metadata>
      <rect id="r1" x="0" y="0" width="1" height="1"><title>child title</title></rect>
    </svg>`,
    'meta.svg',
  );
  assertEqual(parsed.document.countElements(), 1);
  assertEqual(parsed.warnings.length, 0);
});

test('SvgParser rejects duplicate explicit ids', () => {
  assertThrows(
    () =>
      parser().parse(
        `<svg width="10" height="10">
          <rect id="r1" x="0" y="0" width="1" height="1"/>
          <circle id="r1" cx="0" cy="0" r="1"/>
        </svg>`,
        'dup.svg',
      ),
    'id already exists: r1',
  );
});

test('SvgParser rejects unknown shape types', () => {
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><polygon id="p1" points="0,0"/></svg>', 'a.svg'),
    'unknown shape type: polygon (is the plugin loaded?)',
  );
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><rect id="r1" x="0" y="0" width="1" height="1"><tspan/></rect></svg>', 'a.svg'),
    'unknown shape type: tspan (is the plugin loaded?)',
  );
});

test('SvgParser rejects missing attributes and invalid numbers', () => {
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><rect id="r1" x="0" y="0" width="1"/></svg>', 'a.svg'),
    'invalid svg: missing attribute "height" on rect',
  );
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><rect id="r1" x="abc" y="0" width="1" height="1"/></svg>', 'a.svg'),
    'invalid svg: invalid number "abc" on rect',
  );
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><circle id="c1" cx="0" cy="0" r="wide"/></svg>', 'a.svg'),
    'invalid svg: invalid number "wide" on circle',
  );
  assertThrows(
    () => parser().parse('<svg width="10" height="10"><line id="l1" x1="0" y1="0" x2="1" y2="oops"/></svg>', 'a.svg'),
    'invalid svg: invalid number "oops" on line',
  );
  assertThrows(
    () =>
      parser().parse(
        '<svg width="10" height="10"><rect id="r1" x="0" y="0" width="1" height="1" stroke-width="thick"/></svg>',
        'a.svg',
      ),
    'invalid svg: invalid number "thick" on rect',
  );
});

test('SvgParser rejects a wrong root element', () => {
  assertThrows(
    () => parser().parse('<html width="10" height="10"/>', 'a.svg'),
    'invalid svg: root element is html, expected <svg>',
  );
});

test('SvgParser rejects malformed XML and malformed viewBox', () => {
  assertThrows(
    () => parser().parse('<svg><rect></svg>', 'a.svg'),
    'invalid svg: mismatched closing tag </svg>, expected </rect>',
  );
  assertThrows(
    () => parser().parse('<svg viewBox="0 0 100"/>', 'a.svg'),
    'invalid svg: invalid viewBox "0 0 100" on svg',
  );
  assertThrows(
    () => parser().parse('<svg width="wide" height="100"/>', 'a.svg'),
    'invalid svg: invalid number "wide" on svg',
  );
});

test('SvgParser reports zero warnings for a fully named file', () => {
  const parsed = parser().parse(
    '<svg width="10" height="10"><rect id="r1" x="0" y="0" width="1" height="1"/></svg>',
    'named.svg',
  );
  assertEquals(parsed.warnings, []);
});
