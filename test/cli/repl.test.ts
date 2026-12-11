import { Readable } from 'node:stream';
import { assertEqual, assertEquals, assertTrue, test } from '../harness.ts';
import { CommandDispatcher } from '../../src/kernel/cli/CommandDispatcher.ts';
import { Repl } from '../../src/kernel/cli/Repl.ts';
import type { ReplOptions } from '../../src/kernel/cli/Repl.ts';
import { createBuiltinCommandRegistry } from '../support/builtinTestRegistries.ts';
import { FakeEditor } from './support/FakeEditor.ts';
import { StringWritable } from './support/StringWritable.ts';

const BANNER = "svg-editor 0.1 — type 'help' for commands";

async function transcript(lines: readonly string[], options: ReplOptions = {}): Promise<string> {
  const input = Readable.from(lines.map((line) => `${line}\n`));
  const output = new StringWritable();
  const dispatcher = new CommandDispatcher(new FakeEditor(null), createBuiltinCommandRegistry());
  const repl = new Repl(dispatcher, { input, output, ...options });
  await repl.run();
  return output.text;
}

test('repl: banner, prompts, silent comments/blank lines and error rendering', async () => {
  const output = await transcript([
    'undo',
    'init 800 600',
    '# a comment line',
    '',
    'create rect bg 0 0 800 600 #ffffff',
    'bogus',
    'move c1 30 0',
  ]);
  const expected = [
    `${BANNER}\n\n`,
    "svg> error: no document. use 'init' or 'read' first\n",
    'svg> init(width=800, height=600)\n',
    'svg> ',
    'svg> ',
    'svg> createShape(rect, bg, [0,0,800,600,#ffffff])\n',
    'svg> error: unknown command: bogus\n',
    'svg> moveShape(c1, 30, 0)\n',
    'svg> \n',
  ].join('');
  assertEquals(output, expected);
});

test('repl: EOF immediately prints banner, blank line, prompt and a final newline', async () => {
  assertEquals(await transcript([]), `${BANNER}\n\nsvg> \n`);
});

test('repl: blank and comment lines never print command output', async () => {
  assertEquals(
    await transcript(['# comment', '# another', '']),
    `${BANNER}\n\nsvg> svg> svg> svg> \n`,
  );
});

test('repl: a lexer error is rendered as a command error on stdout', async () => {
  const output = await transcript(['create text t 1 2 "oops']);
  assertTrue(output.includes('error: unterminated quote\n'));
  assertTrue(output.endsWith('svg> \n'));
});

test('repl: final newline on EOF can be disabled for embedded use', async () => {
  const output = await transcript([], { finalNewline: false });
  assertEqual(output, `${BANNER}\n\nsvg> `);
});

test('repl: help works before any document exists', async () => {
  const output = await transcript(['help']);
  assertTrue(output.includes('svg> svg-editor commands\n'));
  assertTrue(output.includes('create <type> <id> [params…] [in <containerId>]'));
});
