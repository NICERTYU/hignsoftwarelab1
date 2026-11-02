import type { ParsedSvg } from './ParsedSvg.ts';

/**
 * Port used by the editor to turn SVG text into a document.
 * Implemented by `SvgParser`; the editor only depends on this interface.
 */
export interface SvgParserPort {
  parse(xml: string, sourcePath: string): ParsedSvg;
}
