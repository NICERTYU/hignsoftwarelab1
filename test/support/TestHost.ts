import type { DocumentHost } from '../../src/kernel/commands/DocumentHost.ts';
import type { Document } from '../../src/kernel/domain/Document.ts';

/** Mutable in-memory `DocumentHost` so command tests never need the Editor. */
export class TestHost implements DocumentHost {
  #document: Document | null;

  constructor(document: Document | null) {
    this.#document = document;
  }

  getDocument(): Document | null {
    return this.#document;
  }

  setDocument(document: Document | null): void {
    this.#document = document;
  }

  /** Convenience accessor: the current document, which must exist. */
  require(): Document {
    if (this.#document === null) {
      throw new Error('test host has no document');
    }
    return this.#document;
  }
}
