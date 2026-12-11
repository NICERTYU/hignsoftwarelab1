import type { Command } from '../extensions/Command.ts';
import type { CommandRegistry } from '../registry/CommandRegistry.ts';

const STANDARD_SECTION_ORDER: readonly string[] = ['Document', 'Shapes', 'Display', 'History'];

/**
 * Dynamically renders `help` from the `CommandRegistry`.
 *
 * Commands provide their own syntax, description and section metadata so adding
 * or removing command plugins updates `help` automatically without touching kernel code.
 */
export class HelpFormatter {
  readonly #commands: CommandRegistry;

  constructor(commands: CommandRegistry) {
    this.#commands = commands;
  }

  format(): string {
    const registered = this.#commands.list();
    const grouped = new Map<string, Command[]>();
    for (const command of registered) {
      const section = command.section ?? 'Plugins';
      const bucket = grouped.get(section) ?? [];
      bucket.push(command);
      grouped.set(section, bucket);
    }

    const sectionOrder: string[] = [];
    for (const standard of STANDARD_SECTION_ORDER) {
      if (grouped.has(standard)) {
        sectionOrder.push(standard);
      }
    }
    for (const section of grouped.keys()) {
      if (!sectionOrder.includes(section)) {
        sectionOrder.push(section);
      }
    }

    let longestSyntax = 0;
    for (const command of registered) {
      longestSyntax = Math.max(longestSyntax, command.syntax.length);
    }
    const width = longestSyntax + 2;

    const lines: string[] = ['svg-editor commands', ''];
    for (const title of sectionOrder) {
      const entries = grouped.get(title) ?? [];
      lines.push(`${title}:`);
      for (const entry of entries) {
        lines.push(`  ${entry.syntax.padEnd(width)}${entry.description}`);
      }
      lines.push('');
    }
    lines.push('Notes:');
    lines.push('  - A document command (init, read, save, canvas resize) disables undo/redo');
    lines.push('    until the next edit command.');
    lines.push('  - Display commands (tree, show, help) never enter the undo history.');
    lines.push('  - One edit command is one undo unit (group is restored in a single step).');
    return lines.join('\n');
  }
}
