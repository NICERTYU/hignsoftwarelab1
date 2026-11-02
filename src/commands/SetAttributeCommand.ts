import type { Document } from '../domain/Document.ts';
import { TextFormat } from '../domain/TextFormat.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `set <id> <attr> <value>` — writes one whitelisted attribute.
 *
 * The whitelist and the numeric validation live in the domain (`Shape.setAttribute`
 * / `setOwnAttribute`), so the command only reports the old value for undo.
 * An attribute that was never set reports an empty previous value.
 */
export class SetAttributeCommand extends EditCommand {
  readonly #id: string;
  readonly #name: string;
  readonly #value: string;

  constructor(id: string, name: string, value: string) {
    super();
    this.#id = id;
    this.#name = name;
    this.#value = value;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    const previous = shape.readAttribute(this.#name) ?? '';
    shape.setAttribute(this.#name, this.#value);
    return {
      message: `${shape.label} updated: ${this.#name}=${TextFormat.quote(this.#value)}`,
      undoMessage: `${shape.label} updated: ${this.#name}=${TextFormat.quote(previous)}`,
    };
  }
}
