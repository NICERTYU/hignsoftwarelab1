import { assertEqual, assertEquals, assertThrows, assertTrue, test } from '../harness.ts';
import { XmlElement } from '../../src/kernel/io/XmlElement.ts';
import { XmlParser } from '../../src/kernel/io/XmlParser.ts';

/** Reads a child element, failing the test when the child is missing. */
function childAt(element: XmlElement, index: number): XmlElement {
  const child = element.children[index];
  if (child === undefined) {
    throw new Error(`expected child ${index} of <${element.name}> to exist`);
  }
  return child;
}

test('XmlParser reads declaration, nesting, attributes and text', () => {
  const root = new XmlParser().parse(
    `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="300">
  <g id="g1">
    <rect x="0" y="0" width="10" height="10"/>
    <text id="t1" x="1" y="2">hello</text>
  </g>
</svg>`,
  );
  assertEqual(root.name, 'svg');
  assertEqual(root.getAttribute('width'), '400');
  assertEqual(root.getAttribute('missing'), undefined);
  assertEqual(root.children.length, 1);

  const group = childAt(root, 0);
  assertEqual(group.name, 'g');
  assertEqual(group.getAttribute('id'), 'g1');
  assertEqual(group.children.length, 2);

  const rect = childAt(group, 0);
  assertEqual(rect.name, 'rect');
  assertEqual(rect.children.length, 0);
  assertEqual(rect.text, '');

  const text = childAt(group, 1);
  assertEqual(text.name, 'text');
  assertEqual(text.text, 'hello');
});

test('XmlParser preserves attribute order and accepts both quote styles', () => {
  const root = new XmlParser().parse(
    `<svg width="400" height='300' viewBox="0 0 400 300" data-note='say "hi"'></svg>`,
  );
  assertEquals(root.attributeNames, ['width', 'height', 'viewBox', 'data-note']);
  assertEqual(root.getAttribute('data-note'), 'say "hi"');
});

test('XmlParser decodes named and numeric entities in text and attributes', () => {
  const root = new XmlParser().parse(
    `<svg title="a &amp; b &lt; c &gt; d &quot;q&quot; &apos;s&apos;" codes="&#65;&#x42;&#x1F600;">A &amp; B &lt; C &gt; D &#9731;</svg>`,
  );
  assertEqual(root.getAttribute('title'), `a & b < c > d "q" 's'`);
  assertEqual(root.getAttribute('codes'), 'AB\u{1F600}');
  assertEqual(root.text, 'A & B < C > D \u2603');
});

test('XmlParser skips comments, processing instructions and DOCTYPE', () => {
  const root = new XmlParser().parse(
    `<?xml version="1.0"?>
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
<!-- leading comment -->
<svg>
  <!-- inner comment -->
  <?some-pi data?>
  <rect x="1" y="2" width="3" height="4"/>
</svg>
<!-- trailing comment -->`,
  );
  assertEqual(root.name, 'svg');
  assertEqual(root.children.length, 1);
  assertEqual(childAt(root, 0).name, 'rect');
});

test('XmlParser skips a DOCTYPE internal subset containing ">"', () => {
  const root = new XmlParser().parse('<!DOCTYPE svg [<!ENTITY foo "bar>">]><svg/>');
  assertEqual(root.name, 'svg');
});

test('XmlParser supports CDATA and whitespace text', () => {
  const root = new XmlParser().parse(
    `<svg><text>a<![CDATA[<b> & c]]>d</text><g>  </g></svg>`,
  );
  assertEqual(childAt(root, 0).text, 'a<b> & cd');
  assertEqual(childAt(root, 1).text, '  ');
});

test('XmlParser accepts a self-closing root and self-closing children', () => {
  assertEqual(new XmlParser().parse('<svg/>').name, 'svg');
  const root = new XmlParser().parse('<svg><rect x="1" /></svg>');
  assertEqual(childAt(root, 0).getAttribute('x'), '1');
});

test('XmlParser rejects malformed documents with invalid svg errors', () => {
  assertThrows(() => new XmlParser().parse(''), 'invalid svg: missing root element');
  assertThrows(() => new XmlParser().parse('   '), 'invalid svg: missing root element');
  assertThrows(() => new XmlParser().parse('</svg>'), 'invalid svg: unexpected closing tag');
  assertThrows(
    () => new XmlParser().parse('<svg><rect></svg>'),
    'invalid svg: mismatched closing tag </svg>, expected </rect>',
  );
  assertThrows(
    () => new XmlParser().parse('<svg>'),
    'invalid svg: unexpected end of input, expected </svg>',
  );
  assertThrows(
    () => new XmlParser().parse('<svg width="400/>'),
    'invalid svg: unterminated value for attribute width in <svg>',
  );
  assertThrows(
    () => new XmlParser().parse('<svg><!-- x</svg>'),
    'invalid svg: unterminated comment',
  );
  assertThrows(
    () => new XmlParser().parse('<svg/><extra/>'),
    'invalid svg: unexpected content after root element',
  );
  assertThrows(
    () => new XmlParser().parse('<svg>&foo;</svg>'),
    'invalid svg: invalid entity reference "&foo;"',
  );
  assertThrows(
    () => new XmlParser().parse('<svg width="1" width="2"/>'),
    'invalid svg: duplicate attribute width on <svg>',
  );
  assertThrows(
    () => new XmlParser().parse('<svg width=400/>'),
    'invalid svg: expected quoted value for attribute width in <svg>',
  );
});

test('XmlParser treats every failure as a CommandError', () => {
  const error = assertThrows(() => new XmlParser().parse('<svg>'));
  assertEqual(error.name, 'CommandError');
  assertTrue(error.message.startsWith('invalid svg: '));
});
