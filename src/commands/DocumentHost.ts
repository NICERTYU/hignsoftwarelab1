import type { Document } from '../domain/Document.ts';

/**
 * The piece of mutable state an edit command operates on.
 *
 * It is implemented by `Editor`. The indirection keeps the command layer free
 * of concrete editor/io details and lets the undo engine swap whole document
 * snapshots atomically.
 */
export interface DocumentHost {
  getDocument(): Document | null;
  setDocument(document: Document | null): void;
}
