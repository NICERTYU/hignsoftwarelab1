import { CommandError } from '../domain/CommandError.ts';
import type { Document } from '../domain/Document.ts';
import type { DocumentHost } from './DocumentHost.ts';

/** The two user-facing messages a successful command produces. */
export interface CommandOutcome {
  /** Printed after the command succeeds (and again after a redo). */
  readonly message: string;
  /** Printed when the command is undone. */
  readonly undoMessage: string;
}

/**
 * Base class of every undoable editing command (Command + Memento pattern).
 *
 * `execute` snapshots the whole document before and after running `apply`. Any
 * error thrown during `apply` (including partial mutations inside an
 * `AttributeHandler`) immediately restores the pristine `before` snapshot so
 * failed commands leave zero side effects.
 */
export abstract class EditCommand {
  #before: Document | null = null;
  #after: Document | null = null;
  #message = '';
  #undoMessage = '';

  /** Runs the command and returns its success message; restores state on failure. */
  execute(host: DocumentHost): string {
    const document = host.getDocument();
    if (document === null) {
      throw new CommandError("no document. use 'init' or 'read' first");
    }
    const before = document.clone();
    let outcome: CommandOutcome;
    try {
      outcome = this.apply(document);
    } catch (error) {
      host.setDocument(before);
      throw error;
    }
    this.#before = before;
    this.#after = document.clone();
    this.#message = outcome.message;
    this.#undoMessage = outcome.undoMessage;
    return outcome.message;
  }

  /** Restores the snapshot captured before the command ran and returns its undo message. */
  undo(host: DocumentHost): string {
    if (this.#before === null) {
      throw new Error('command has not been executed');
    }
    host.setDocument(this.#before.clone());
    return this.#undoMessage;
  }

  /** Restores the snapshot captured after the command ran and repeats its success message. */
  redo(host: DocumentHost): string {
    if (this.#after === null) {
      throw new Error('command has not been executed');
    }
    host.setDocument(this.#after.clone());
    return this.#message;
  }

  /** The single business operation of the concrete command. */
  protected abstract apply(document: Document): CommandOutcome;
}
