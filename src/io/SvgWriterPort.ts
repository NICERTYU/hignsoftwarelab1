import type { Document } from '../domain/Document.ts';

/**
 * Port used by the editor to serialise a document to SVG text.
 * Implemented by `SvgWriter`; the editor only depends on this interface.
 */
export interface SvgWriterPort {
  serialize(document: Document): string;
}
