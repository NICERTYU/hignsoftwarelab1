import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SvgBadgeMatcher } from '../out/SvgBadgeMatcher.js';
import { SvgOutlineParser } from '../out/SvgOutlineParser.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const parser = new SvgOutlineParser();

let passed = 0;
function runTest(name: string, fn: () => void): void {
  fn();
  passed += 1;
  process.stdout.write(`  ok    ${name}\n`);
}

function lineNumberAt(text: string, offset: number): number {
  return text.slice(0, offset).split('\n').length;
}

runTest('A.1 badge: regular .svg files match, case-insensitive', () => {
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/example.svg', true), true);
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/ICON.SVG', true), true);
  assert.equal(SvgBadgeMatcher.shouldDecorate('C:\\work\\diagram.svg', true), true);
});

runTest('A.1 badge: non-SVG files, dotfile .svg and directories named *.svg do NOT match', () => {
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/notes.txt', true), false);
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/readme.md', true), false);
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/.svg', true), false);
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/folder.svg', false), false);
  assert.equal(SvgBadgeMatcher.shouldDecorate('/work/sub/dir', false), false);
});

runTest('A.2 outline: parses nested groups, id and unnamed elements with exact line numbers', () => {
  const samplePath = join(__dirname, '..', 'examples', 'flowchart.svg');
  const xml = readFileSync(samplePath, 'utf8');
  const roots = parser.parseSafe(xml);

  assert.equal(roots.length, 1);
  const svg = roots[0]!;
  assert.equal(svg.displayName, 'svg');
  assert.equal(lineNumberAt(xml, svg.selectionStartOffset), 2);
  assert.equal(svg.children.length, 1);

  const flowchart = svg.children[0]!;
  assert.equal(flowchart.displayName, 'g#flowchart');
  assert.equal(lineNumberAt(xml, flowchart.selectionStartOffset), 3);
  assert.equal(flowchart.children.length, 4);

  const node1 = flowchart.children[0]!;
  assert.equal(node1.displayName, 'g#node1');
  assert.deepEqual(
    node1.children.map((c) => c.displayName),
    ['rect#start', 'text'],
  );
  assert.equal(lineNumberAt(xml, node1.children[0]!.selectionStartOffset), 5);
  assert.equal(lineNumberAt(xml, node1.children[1]!.selectionStartOffset), 6);

  const node2 = flowchart.children[1]!;
  assert.equal(node2.displayName, 'g#node2');
  assert.deepEqual(
    node2.children.map((c) => c.displayName),
    ['rect#node2-rect', 'text#node2-label'],
  );

  assert.equal(flowchart.children[2]!.displayName, 'line#arrow1');
  assert.equal(flowchart.children[3]!.displayName, 'circle');

  // Verify VSCode invariant: every node has startOffset <= selectionStartOffset <= selectionEndOffset <= endOffset
  const verifyRanges = (node: typeof svg): void => {
    assert.ok(node.startOffset <= node.selectionStartOffset);
    assert.ok(node.selectionStartOffset < node.selectionEndOffset);
    assert.ok(node.selectionEndOffset <= node.endOffset);
    for (const child of node.children) {
      assert.ok(node.startOffset <= child.startOffset);
      assert.ok(child.endOffset <= node.endOffset);
      verifyRanges(child);
    }
  };
  verifyRanges(svg);
});

runTest('A.2 outline: editing document updates outline immediately on re-parse', () => {
  const before = '<svg><g id="g1"><rect id="r1" x="0" y="0" width="10" height="10"/></g></svg>';
  const after =
    '<svg><g id="g1"><rect id="r1" x="0" y="0" width="10" height="10"/><text id="t1">Hi</text></g></svg>';

  const treeBefore = parser.parseSafe(before);
  assert.deepEqual(
    treeBefore[0]!.children[0]!.children.map((c) => c.displayName),
    ['rect#r1'],
  );

  const treeAfter = parser.parseSafe(after);
  assert.deepEqual(
    treeAfter[0]!.children[0]!.children.map((c) => c.displayName),
    ['rect#r1', 'text#t1'],
  );
});

runTest('A.2 outline: incomplete or malformed XML clears outline without throwing', () => {
  const brokenInputs = [
    '',
    '   \n  ',
    '<svg><g id="open"><rect id="r1"',
    '<svg><g id="a"></svg>',
    '<svg><rect id="unterminated></svg>',
    '<svg><!-- unterminated comment </svg>',
    '<notSvg><child/></notSvg>',
    '<svg><rect id="dup" id="dup"/></svg>',
  ];
  for (const input of brokenInputs) {
    assert.deepEqual(parser.parseSafe(input), []);
  }
});

runTest('A.2 outline: handles UTF-8 BOM, comments, DOCTYPE, CDATA, namespace prefixes and empty id', () => {
  const xml =
    '\uFEFF<?xml version="1.0"?>\n' +
    '<!DOCTYPE svg [<!ENTITY x "1">]>\n' +
    '<!-- top comment -->\n' +
    '<svg:svg id="">\n' +
    '  <svg:g id="grp">\n' +
    '    <svg:text><![CDATA[hello <world>]]></svg:text>\n' +
    '    <svg:path id="p1" d="M0 0 L10 10"/>\n' +
    '  </svg:g>\n' +
    '</svg:svg>';

  const roots = parser.parseSafe(xml);
  assert.equal(roots.length, 1);
  const svg = roots[0]!;
  assert.equal(svg.displayName, 'svg');
  assert.equal(xml.slice(svg.selectionStartOffset, svg.selectionEndOffset), 'svg:svg');
  assert.equal(svg.children[0]!.displayName, 'g#grp');
  assert.deepEqual(
    svg.children[0]!.children.map((c) => c.displayName),
    ['text', 'path#p1'],
  );
});

process.stdout.write(`\n${passed}/${passed} vscode extension tests passed\n`);
