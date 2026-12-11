import { assertEquals, test } from '../harness.ts';
import { ShowFormatter } from '../../src/kernel/cli/ShowFormatter.ts';
import { buildSampleDocument } from './support/sampleDocument.ts';

const formatter = new ShowFormatter();

test('show: leaf under a container prints parent label and indented details', () => {
  const document = buildSampleDocument();
  const circle = document.require('c1');
  const expected = [
    'circle#c1  parent=g#markers',
    '  cx=100 cy=100 r=20',
    '  fill=red',
  ].join('\n');
  assertEquals(formatter.format(circle), expected);
});

test('show: root-level shape reports the canvas as its parent', () => {
  const document = buildSampleDocument();
  assertEquals(
    formatter.format(document.require('title')),
    ['text#title  parent=svg', '  x=20 y=40', '  text="My Diagram"'].join('\n'),
  );
});

test('show: a container with no geometry and no presentation only has the header', () => {
  const document = buildSampleDocument();
  assertEquals(formatter.format(document.require('markers')), 'g#markers  parent=svg');
});
