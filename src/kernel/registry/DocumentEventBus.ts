import type {
  DocumentLifecycleEvent,
  DocumentLifecycleListener,
} from '../extensions/DocumentLifecycleEvent.ts';

/**
 * In-memory synchronous event hub allowing plugins (such as `modified-star`)
 * to react to document lifecycle changes without accessing editor internals.
 */
export class DocumentEventBus {
  readonly #listeners = new Set<DocumentLifecycleListener>();

  subscribe(listener: DocumentLifecycleListener): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  emit(event: DocumentLifecycleEvent): void {
    for (const listener of [...this.#listeners]) {
      listener(event);
    }
  }
}
