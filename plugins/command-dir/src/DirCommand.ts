import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import type { Command, CommandContext } from '../../../src/kernel/extensions/Command.ts';
import { DirectoryReadError } from './DirectoryReadError.ts';
import type { DirectoryEntry, DirectoryEntryKind, DirectoryReader } from './DirectoryReader.ts';

const KIND_ORDER: Readonly<Record<DirectoryEntryKind, number>> = {
  dir: 0,
  file: 1,
  symlink: 2,
  other: 3,
};

const KIND_TAG: Readonly<Record<DirectoryEntryKind, string>> = {
  dir: '[DIR]',
  file: '[FILE]',
  symlink: '[LINK]',
  other: '[OTHER]',
};

/**
 * `dir` command plugin (**Client** in the Adapter pattern): lists direct
 * entries of the CLI process's current working directory without depending on
 * an SVG document or mutating undo/redo state.
 *
 * Output formatting per Lab1 Phase 2 §2.2:
 * - includes hidden items starting with `.`, excludes `.` and `..`;
 * - `[DIR]  <name>`, `[FILE]  <name>`, `[LINK]  <name>`, `[OTHER]  <name>`
 *   (tag followed by exactly two spaces and entry name);
 * - directories first, then regular files, then special entries (symlinks are
 *   not traversed), each group sorted ascending by deterministic code-point order;
 * - empty directory -> `(empty directory)`;
 * - read error -> `CommandError('cannot read directory: <path>')`.
 */
export class DirCommand implements Command {
  readonly name = 'dir';
  readonly syntax = 'dir';
  readonly description = 'list files and subdirectories in the current working directory';
  readonly section = 'Display';
  readonly requiresDocument = false;

  readonly #reader: DirectoryReader;

  constructor(reader: DirectoryReader) {
    this.#reader = reader;
  }

  execute(args: readonly string[], _context: CommandContext): string {
    if (args.length !== 0) {
      throw new CommandError(`usage: ${this.syntax}`);
    }
    const cwd = this.#reader.getWorkingDirectory();
    let rawEntries: readonly DirectoryEntry[];
    try {
      rawEntries = this.#reader.listEntries(cwd);
    } catch (error) {
      if (error instanceof DirectoryReadError) {
        throw new CommandError(`cannot read directory: ${error.path}`);
      }
      throw new CommandError(`cannot read directory: ${cwd}`);
    }

    const filtered = rawEntries.filter((entry) => entry.name !== '.' && entry.name !== '..');
    if (filtered.length === 0) {
      return '(empty directory)';
    }

    const sorted = [...filtered].sort((left, right) => {
      const groupDiff = KIND_ORDER[left.kind] - KIND_ORDER[right.kind];
      if (groupDiff !== 0) {
        return groupDiff;
      }
      return left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
    });

    return sorted.map((entry) => `${KIND_TAG[entry.kind]}  ${entry.name}`).join('\n');
  }
}
