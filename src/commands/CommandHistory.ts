import { CommandError } from '../domain/CommandError.ts';
import type { DocumentHost } from './DocumentHost.ts';
import type { EditCommand } from './EditCommand.ts';

/**
 * The undo/redo stacks of one editor session.
 *
 * Editing commands are grouped one command == one undo unit. Document (io)
 * commands lock the history until the next successful edit command, because
 * undo across a `read`/`init`/`save`/canvas resize would restore a document
 * that no longer corresponds to the file the user is working on.
 */
export class CommandHistory {
  readonly #undoStack: EditCommand[] = [];
  readonly #redoStack: EditCommand[] = [];
  #locked = false;

  /** Runs an edit command; on success clears the redo stack and unlocks undo. */
  execute(command: EditCommand, host: DocumentHost): string {
    const message = command.execute(host);
    this.#undoStack.push(command);
    this.#redoStack.length = 0;
    this.#locked = false;
    return message;
  }

  /** Undoes the most recent edit command. */
  undo(host: DocumentHost): string {
    if (this.#locked) {
      throw new CommandError('undo not allowed after io command');
    }
    const command = this.#undoStack.pop();
    if (command === undefined) {
      throw new CommandError('nothing to undo');
    }
    try {
      const message = command.undo(host);
      this.#redoStack.push(command);
      return message;
    } catch (error) {
      this.#undoStack.push(command);
      throw error;
    }
  }

  /** Redoes the most recently undone command. */
  redo(host: DocumentHost): string {
    if (this.#locked) {
      throw new CommandError('redo not allowed after io command');
    }
    const command = this.#redoStack.pop();
    if (command === undefined) {
      throw new CommandError('nothing to redo');
    }
    try {
      const message = command.redo(host);
      this.#undoStack.push(command);
      return message;
    } catch (error) {
      this.#redoStack.push(command);
      throw error;
    }
  }

  /** Forbids undo/redo until the next successful edit command (io commands). */
  lock(): void {
    this.#locked = true;
  }

  /** Drops both stacks and locks the history (a new document was loaded). */
  clear(): void {
    this.#undoStack.length = 0;
    this.#redoStack.length = 0;
    this.#locked = true;
  }
}
