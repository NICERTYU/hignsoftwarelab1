import type { Document } from '../domain/Document.ts';

/** Kinds of document lifecycle events published by the kernel editor. */
export type DocumentLifecycleEventType =
  | 'init'
  | 'read'
  | 'save'
  | 'canvas'
  | 'edit'
  | 'undo'
  | 'redo';

/** Read-only notification payload emitted after a document operation succeeds. */
export interface DocumentLifecycleEvent {
  readonly type: DocumentLifecycleEventType;
  readonly document: Document;
}

/** Listener registered via `PluginContext.onDocumentEvent`. */
export type DocumentLifecycleListener = (event: DocumentLifecycleEvent) => void;
