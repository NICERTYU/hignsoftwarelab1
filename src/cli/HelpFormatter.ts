/** One row of the help table: the command syntax and its one-line description. */
interface HelpEntry {
  readonly syntax: string;
  readonly description: string;
}

/** A titled group of commands (purely organisational, format is free per contract). */
interface HelpSection {
  readonly title: string;
  readonly entries: readonly HelpEntry[];
}

const SECTIONS: readonly HelpSection[] = [
  {
    title: 'Document',
    entries: [
      { syntax: 'init [w] [h]', description: 'new empty canvas (default 800x600)' },
      { syntax: 'read <file.svg>', description: 'load an SVG file as the current document' },
      { syntax: 'save [file.svg]', description: 'save the document (default: its source path)' },
      { syntax: 'canvas [w] [h]', description: 'show the canvas size, or resize it' },
    ],
  },
  {
    title: 'Shapes',
    entries: [
      {
        syntax: 'create <type> <id> [params…] [in <containerId>]',
        description: 'create a rect/circle/ellipse/line/text/g shape',
      },
      { syntax: 'delete <id>', description: 'delete a shape (a container with all descendants)' },
      { syntax: 'move <id> <dx> <dy>', description: 'translate a shape by a delta' },
      { syntax: 'scale <id> <factor>', description: 'scale all geometry by a positive factor' },
      {
        syntax: 'set <id> <attr> <value>',
        description: 'set fill/stroke/stroke-width, a geometry attribute or text',
      },
      {
        syntax: 'group <newId> <id1> <id2>…',
        description: 'collect existing shapes into a new container',
      },
      { syntax: 'ungroup <gid>', description: 'dissolve a container, promoting its children' },
      { syntax: 'addto <gid> <id>', description: 'move an existing shape into a container' },
      { syntax: 'front <id>', description: 'move a shape to the front of its siblings' },
      { syntax: 'back <id>', description: 'move a shape to the back of its siblings' },
    ],
  },
  {
    title: 'Display',
    entries: [
      { syntax: 'tree [id]', description: 'show the document tree, or the subtree at id' },
      { syntax: 'show <id>', description: "show one shape's attribute details" },
      { syntax: 'help', description: 'show this command list' },
    ],
  },
  {
    title: 'History',
    entries: [
      { syntax: 'undo', description: 'undo the last edit command' },
      { syntax: 'redo', description: 'redo the last undone edit command' },
    ],
  },
];

/**
 * Renders the `help` display: every command with its syntax and a one-line
 * description in two aligned columns, followed by the undo/redo rules.
 * The exact layout is free per the design contract (§5.1), tests only pin the
 * presence of every command/syntax pair.
 */
export class HelpFormatter {
  format(): string {
    const width = this.syntaxColumnWidth() + 2;
    const lines: string[] = ['svg-editor commands', ''];
    for (const section of SECTIONS) {
      lines.push(`${section.title}:`);
      for (const entry of section.entries) {
        lines.push(`  ${entry.syntax.padEnd(width)}${entry.description}`);
      }
      lines.push('');
    }
    lines.push('Notes:');
    lines.push(
      '  - A document command (init, read, save, canvas resize) disables undo/redo',
    );
    lines.push('    until the next edit command.');
    lines.push('  - Display commands (tree, show, help) never enter the undo history.');
    lines.push('  - One edit command is one undo unit (group is restored in a single step).');
    return lines.join('\n');
  }

  private syntaxColumnWidth(): number {
    let longest = 0;
    for (const section of SECTIONS) {
      for (const entry of section.entries) {
        longest = Math.max(longest, entry.syntax.length);
      }
    }
    return longest;
  }
}
