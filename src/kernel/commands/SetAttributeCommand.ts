import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import { TextFormat } from '../domain/TextFormat.ts';
import type { AttributeApplyResult } from '../extensions/AttributeHandler.ts';
import { AttributeHandlerRegistry } from '../registry/AttributeHandlerRegistry.ts';
import { EditCommand } from './EditCommand.ts';
import type { CommandOutcome } from './EditCommand.ts';

/**
 * `set <id> <attr> <value>` — updates an attribute via `AttributeHandler`
 * extension point or falls back to Phase 1's `Shape.setAttribute` whitelist.
 *
 * When a registered `AttributeHandler` matches `(shape, attr)`:
 * - it executes exclusively (errors NEVER fall through to default handling);
 * - all modifications run inside `EditCommand`'s single Memento transaction so
 *   multi-subpart edits undo/redo atomically and partial failures roll back.
 */
export class SetAttributeCommand extends EditCommand {
  readonly #id: string;
  readonly #name: string;
  readonly #value: string;
  readonly #handlers: AttributeHandlerRegistry;

  constructor(
    id: string,
    name: string,
    value: string,
    handlers: AttributeHandlerRegistry = new AttributeHandlerRegistry(),
  ) {
    super();
    this.#id = id;
    this.#name = name;
    this.#value = value;
    this.#handlers = handlers;
  }

  protected override apply(document: Document): CommandOutcome {
    const shape = document.require(this.#id);
    const handler = this.#handlers.resolve(shape, this.#name, document);
    if (handler !== null) {
      const previousBefore = handler.read?.(shape, this.#name, document);
      let result: AttributeApplyResult | void;
      try {
        result = handler.apply(shape, this.#name, this.#value, document);
      } catch (error) {
        if (error instanceof CommandError) {
          throw error;
        }
        const detail = error instanceof Error ? error.message : String(error);
        throw new CommandError(`attribute handler "${handler.name}" failed: ${detail}`);
      }
      const previous =
        result !== undefined && 'previousValue' in result ? result.previousValue : previousBefore;
      return {
        message:
          result?.message ??
          `${shape.label} updated: ${this.#name}=${TextFormat.quote(this.#value)}`,
        undoMessage:
          result?.undoMessage ??
          (previous === undefined
            ? `${shape.label} updated: ${this.#name} removed`
            : `${shape.label} updated: ${this.#name}=${TextFormat.quote(previous)}`),
      };
    }

    const previous = shape.readAttribute(this.#name);
    shape.setAttribute(this.#name, this.#value);
    return {
      message: `${shape.label} updated: ${this.#name}=${TextFormat.quote(this.#value)}`,
      undoMessage:
        previous === undefined
          ? `${shape.label} updated: ${this.#name} removed`
          : `${shape.label} updated: ${this.#name}=${TextFormat.quote(previous)}`,
    };
  }
}
