import type { Document } from '../domain/Document.ts';

/** Port used by the editor to serialise a document to SVG text. */
export interface SvgWriterPort {
  serialize(document: Document): string;
}
