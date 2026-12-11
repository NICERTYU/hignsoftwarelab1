import { assertEquals, assertThrows, test } from '../harness.ts';
import { CommandLexer } from '../../src/kernel/cli/CommandLexer.ts';

const lexer = new CommandLexer();

test('lexer: blank lines and whole-line comments produce no tokens', () => {
  assertEquals(lexer.tokenize(''), []);
  assertEquals(lexer.tokenize('   '), []);
  assertEquals(lexer.tokenize('\t \t'), []);
  assertEquals(lexer.tokenize('# a comment'), []);
  assertEquals(lexer.tokenize('   # indented comment'), []);
});

test('lexer: splits on arbitrary whitespace', () => {
  assertEquals(lexer.tokenize('init 800 600'), ['init', '800', '600']);
  assertEquals(lexer.tokenize('  init\t800   600  '), ['init', '800', '600']);
  assertEquals(lexer.tokenize('undo'), ['undo']);
});

test('lexer: double quotes group one token and are removed', () => {
  assertEquals(lexer.tokenize('create text t1 20 40 "My Diagram"'), [
    'create',
    'text',
    't1',
    '20',
    '40',
    'My Diagram',
  ]);
  assertEquals(lexer.tokenize('set t1 text ""'), ['set', 't1', 'text', '']);
  assertEquals(lexer.tokenize('set t1 text "in"'), ['set', 't1', 'text', 'in']);
  assertEquals(lexer.tokenize('a"b c"d'), ['ab cd']);
});

test('lexer: supports \\" and \\\\ escapes inside quoted tokens', () => {
  assertEquals(lexer.tokenize('set t1 text "say \\"hi\\""'), ['set', 't1', 'text', 'say "hi"']);
  assertEquals(lexer.tokenize('set t1 text "a\\\\b"'), ['set', 't1', 'text', 'a\\b']);
});

test('lexer: a non-leading # is an ordinary character (colours, set values)', () => {
  assertEquals(lexer.tokenize('create rect bg 0 0 800 600 #ffffff'), [
    'create',
    'rect',
    'bg',
    '0',
    '0',
    '800',
    '600',
    '#ffffff',
  ]);
  assertEquals(lexer.tokenize('x # not a comment'), ['x', '#', 'not', 'a', 'comment']);
});

test('lexer: an unterminated quote is a command error', () => {
  assertThrows(() => lexer.tokenize('create text t 1 2 "oops'), 'unterminated quote');
  assertThrows(() => lexer.tokenize('set t1 text "trailing slash \\'), 'unterminated quote');
});
