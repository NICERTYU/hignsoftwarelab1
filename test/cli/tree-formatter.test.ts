import { assertEquals, test } from '../harness.ts';
import { TreeFormatter } from '../../src/kernel/cli/TreeFormatter.ts';
import { Document } from '../../src/kernel/domain/Document.ts';
import { buildFlowchartDocument, buildSampleDocument } from './support/sampleDocument.ts';

const formatter = new TreeFormatter();

test('tree: full document matches the contract sample alignment rule', () => {
  const expected = [
    'svg (800x600)',
    '├── rect#bg     x=0 y=0 w=800 h=600 fill=#ffffff',
    '├── text#title  (20,40) "My Diagram"',
    '└── g#markers',
    '    ├── circle#c1  cx=100 cy=100 r=20 fill=red',
    '    └── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff',
  ].join('\n');
  assertEquals(formatter.format(buildSampleDocument()), expected);
});

test('tree: nested containers use │ / space indents and per-level alignment', () => {
  const expected = [
    'svg (800x600)',
    '└── g#flowchart',
    '    ├── g#node1',
    '    │   ├── rect#start        x=120 y=100 w=160 h=60 fill=#4a90d9',
    '    │   └── text#start-label  (155,135) "开始"',
    '    └── line#arrow1  (280,130) -> (520,130) stroke=black',
  ].join('\n');
  assertEquals(formatter.format(buildFlowchartDocument()), expected);
});

test('tree <id>: prints the subtree rooted at id without a root prefix', () => {
  const expected = [
    'g#markers',
    '├── circle#c1  cx=100 cy=100 r=20 fill=red',
    '└── rect#box   x=200 y=80 w=60 h=60 fill=#3366ff',
  ].join('\n');
  assertEquals(formatter.format(buildSampleDocument(), 'markers'), expected);
});

test('tree <id>: a leaf root prints label + two spaces + geometry', () => {
  assertEquals(
    formatter.format(buildSampleDocument(), 'c1'),
    'circle#c1  cx=100 cy=100 r=20 fill=red',
  );
});

test('tree <id>: a container root without geometry prints only the label', () => {
  assertEquals(formatter.format(buildFlowchartDocument(), 'node1'), [
    'g#node1',
    '├── rect#start        x=120 y=100 w=160 h=60 fill=#4a90d9',
    '└── text#start-label  (155,135) "开始"',
  ].join('\n'));
});

test('tree: an empty document prints only the svg line', () => {
  assertEquals(formatter.format(new Document()), 'svg (800x600)');
});
