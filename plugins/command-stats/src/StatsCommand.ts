import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import type { Container } from '../../../src/kernel/domain/Container.ts';
import type { Command, CommandContext } from '../../../src/kernel/extensions/Command.ts';

/**
 * `stats` command plugin: counts leaf shapes by type (in first-seen DFS order)
 * and containers (excluding root `<svg>`). Read-only; never touches undo stack.
 */
export class StatsCommand implements Command {
  readonly name = 'stats';
  readonly syntax = 'stats';
  readonly description = 'show shape type counts and container summary';
  readonly section = 'Display';
  readonly requiresDocument = true;

  execute(args: readonly string[], context: CommandContext): string {
    if (args.length !== 0) {
      throw new CommandError(`usage: ${this.syntax}`);
    }
    const document = context.requireDocument();
    const leafCounts = new Map<string, number>();
    let totalLeaves = 0;
    let containers = 0;

    const visit = (container: Container): void => {
      for (const child of container.children) {
        if (child.isContainer) {
          containers += 1;
          visit(child as Container);
        } else {
          totalLeaves += 1;
          leafCounts.set(child.typeName, (leafCounts.get(child.typeName) ?? 0) + 1);
        }
      }
    };
    visit(document.root);

    const summary = `(total ${totalLeaves}, containers ${containers})`;
    if (leafCounts.size === 0) {
      return summary;
    }
    const entries: string[] = [];
    for (const [typeName, count] of leafCounts) {
      entries.push(`${typeName}: ${count}`);
    }
    return `${entries.join('  ')}  ${summary}`;
  }
}
