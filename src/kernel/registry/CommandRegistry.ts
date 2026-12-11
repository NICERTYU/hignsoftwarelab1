import type { Command } from '../extensions/Command.ts';
import { PluginContractError } from '../extensions/PluginContractError.ts';

/**
 * Registry of CLI commands (Extension Point 2).
 *
 * Consumed by `CommandDispatcher` and `HelpFormatter`; the kernel never
 * enumerates concrete command names.
 */
export class CommandRegistry {
  readonly #commands = new Map<string, Command>();

  static validateCommand(command: Command): void {
    if (typeof command !== 'object' || command === null) {
      throw new PluginContractError('Command must be an object');
    }
    if (typeof command.name !== 'string' || command.name.trim().length === 0) {
      throw new PluginContractError('Command.name must be a non-empty string');
    }
    if (typeof command.syntax !== 'string' || command.syntax.trim().length === 0) {
      throw new PluginContractError(`Command "${command.name}" must define a non-empty syntax`);
    }
    if (typeof command.description !== 'string' || command.description.trim().length === 0) {
      throw new PluginContractError(`Command "${command.name}" must define a non-empty description`);
    }
    if (typeof command.execute !== 'function') {
      throw new PluginContractError(`Command "${command.name}" must implement execute(args, ctx)`);
    }
  }

  register(command: Command): void {
    CommandRegistry.validateCommand(command);
    if (this.#commands.has(command.name)) {
      throw new PluginContractError(`duplicate command: ${command.name}`);
    }
    this.#commands.set(command.name, command);
  }

  has(name: string): boolean {
    return this.#commands.has(name);
  }

  get(name: string): Command | undefined {
    return this.#commands.get(name);
  }

  list(): readonly Command[] {
    return [...this.#commands.values()];
  }
}
