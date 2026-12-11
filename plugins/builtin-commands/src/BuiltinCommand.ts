import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import type { Command, CommandContext } from '../../../src/kernel/extensions/Command.ts';

/** Specification for constructing one built-in `Command` instance. */
export interface BuiltinCommandSpec {
  readonly name: string;
  readonly syntax: string;
  readonly description: string;
  readonly section: string;
  readonly requiresDocument: boolean;
  readonly minArgs: number;
  readonly maxArgs: number;
  readonly run: (args: readonly string[], context: CommandContext) => string;
}

/** Concrete `Command` implementation shared by the 19 Phase 1 built-in commands. */
export class BuiltinCommand implements Command {
  readonly name: string;
  readonly syntax: string;
  readonly description: string;
  readonly section: string;
  readonly requiresDocument: boolean;
  readonly #minArgs: number;
  readonly #maxArgs: number;
  readonly #run: (args: readonly string[], context: CommandContext) => string;

  constructor(spec: BuiltinCommandSpec) {
    this.name = spec.name;
    this.syntax = spec.syntax;
    this.description = spec.description;
    this.section = spec.section;
    this.requiresDocument = spec.requiresDocument;
    this.#minArgs = spec.minArgs;
    this.#maxArgs = spec.maxArgs;
    this.#run = spec.run;
  }

  execute(args: readonly string[], context: CommandContext): string {
    if (args.length < this.#minArgs || args.length > this.#maxArgs) {
      throw new CommandError(`usage: ${this.syntax}`);
    }
    return this.#run(args, context);
  }
}
