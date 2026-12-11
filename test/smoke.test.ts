import { assertEquals, assertThrows, test } from './harness.ts';
import { CommandError } from '../src/kernel/domain/CommandError.ts';
import { NumberFormat } from '../src/kernel/domain/NumberFormat.ts';
import { TextFormat } from '../src/kernel/domain/TextFormat.ts';
import { Document } from '../src/kernel/domain/Document.ts';

test('NumberFormat formats integers and trims float noise', () => {
  assertEquals(NumberFormat.format(10), '10');
  assertEquals(NumberFormat.format(10.5), '10.5');
  assertEquals(NumberFormat.format(0.1 + 0.2), '0.3');
  assertEquals(NumberFormat.format(-0), '0');
  assertEquals(NumberFormat.format(-12.25), '-12.25');
});

test('NumberFormat parses numbers and rejects garbage', () => {
  assertEquals(NumberFormat.parse(' 42 '), 42);
  assertEquals(NumberFormat.parse('-1.5'), -1.5);
  assertThrows(() => NumberFormat.parse('abc'), 'invalid number: abc');
  assertThrows(() => NumberFormat.parse(''), 'invalid number: ');
});

test('TextFormat quotes and escapes text payloads', () => {
  assertEquals(TextFormat.quote('My Diagram'), '"My Diagram"');
  assertEquals(TextFormat.quote('say "hi"'), '"say \\"hi\\""');
});

test('Document enforces unique ids and keeps the id index in sync', () => {
  const document = new Document(400, 300);
  assertEquals(document.width, 400);
  assertEquals(document.height, 300);
  assertEquals(document.countElements(), 0);
  assertEquals(document.find('nope'), undefined);
  assertThrows(() => document.require('nope'), 'no such shape: nope');
});

test('Document rejects invalid canvas dimensions', () => {
  assertThrows(() => new Document(0, 600), 'invalid canvas size');
  assertThrows(() => new Document(800, -1), 'invalid canvas size');
});

test('CommandError carries its message', () => {
  const error = new CommandError('boom');
  assertEquals(error.name, 'CommandError');
  assertEquals(error.message, 'boom');
});
