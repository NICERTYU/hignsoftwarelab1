import type { Document } from '../domain/Document.ts';

/**
 * Minimal storage contract shared between `Editor` and the `commands` layer.
 * Commands read the current document and swap in cloned snapshots on undo/redo.
 */
export interface DocumentHost {
  getDocument(): Document | null;
  setDocument(document: Document | null): void;
}
