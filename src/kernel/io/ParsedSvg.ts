import type { Document } from '../domain/Document.ts';

/** Result of parsing an SVG file: a fresh document plus non-fatal warnings. */
export interface ParsedSvg {
  readonly document: Document;
  readonly warnings: readonly string[];
}
