import type { ParsedSvg } from './ParsedSvg.ts';

/** Port used by the editor to turn SVG text into a document. */
export interface SvgParserPort {
  parse(xml: string, sourcePath: string): ParsedSvg;
}
