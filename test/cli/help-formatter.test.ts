import { assertEquals, assertTrue, test } from '../harness.ts';
import { HelpFormatter } from '../../src/kernel/cli/HelpFormatter.ts';
import { createBuiltinCommandRegistry } from '../support/builtinTestRegistries.ts';

const COMMANDS: readonly (readonly [string, string])[] = [
  ['init [w] [h]', 'new empty canvas'],
  ['read <file.svg>', 'load an SVG file'],
  ['save [file.svg]', 'save the document'],
  ['canvas [w] [h]', 'show the canvas size'],
  ['create <type> <id> [params…] [in <containerId>]', 'create a rect/circle'],
  ['delete <id>', 'delete a shape'],
  ['move <id> <dx> <dy>', 'translate a shape'],
  ['scale <id> <factor>', 'scale all geometry'],
  ['set <id> <attr> <value>', 'set fill/stroke'],
  ['group <newId> <id1> <id2>…', 'collect existing shapes'],
  ['ungroup <gid>', 'dissolve a container'],
  ['addto <gid> <id>', 'move an existing shape'],
  ['front <id>', 'move a shape to the front'],
  ['back <id>', 'move a shape to the back'],
  ['tree [id]', 'show the document tree'],
  ['show <id>', "show one shape's attribute details"],
  ['help', 'show this command list'],
  ['undo', 'undo the last edit command'],
  ['redo', 'redo the last undone edit command'],
];

const help = new HelpFormatter(createBuiltinCommandRegistry()).format();
const longestSyntax = Math.max(...COMMANDS.map(([syntax]) => syntax.length));
const descriptionColumn = 2 + longestSyntax + 2;

test('help: lists every command with its syntax and a description', () => {
  const lines = help.split('\n');
  for (const [syntax, description] of COMMANDS) {
    const line = lines.find((candidate) => candidate.startsWith(`  ${syntax}`));
    assertTrue(line !== undefined, `missing help row for ${syntax}`);
    assertTrue(
      (line as string).slice(descriptionColumn).startsWith(description),
      `help row for ${syntax} should describe it as: ${description}`,
    );
  }
});

test('help: description column is aligned across all command rows', () => {
  const lines = help.split('\n');
  for (const [syntax] of COMMANDS) {
    const line = lines.find((candidate) => candidate.startsWith(`  ${syntax}`));
    assertTrue(line !== undefined, `missing help row for ${syntax}`);
    const row = line as string;
    assertEquals(row.slice(0, 2 + syntax.length), `  ${syntax}`);
    assertEquals(
      row.slice(2 + syntax.length, descriptionColumn),
      ' '.repeat(descriptionColumn - 2 - syntax.length),
      `bad column padding for ${syntax}`,
    );
  }
});

test('help: documents the undo/redo and display-command rules', () => {
  assertTrue(help.includes('Notes:'));
  assertTrue(help.includes('disables undo/redo'));
  assertTrue(help.includes('never enter the undo history'));
  assertTrue(help.includes('one undo unit'));
});
