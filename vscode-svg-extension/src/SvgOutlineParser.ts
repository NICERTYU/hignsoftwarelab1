import { SvgOutlineNode } from './SvgOutlineNode';

interface ParseState {
  readonly source: string;
  index: number;
}

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[A-Za-z0-9_:.\-]/;
const WHITESPACE = /[ \t\r\n]/;

/**
 * Pure TypeScript recursive-descent XML/SVG parser tailored for IDE outline
 * navigation.
 *
 * Compared with Phase 1's `src/io/XmlParser.ts`:
 * - records exact UTF-16 source spans (`startOffset..endOffset` and opening-tag
 *   `selectionStartOffset..selectionEndOffset`) without slicing off BOM;
 * - accepts arbitrary valid SVG elements (`<path>`, `<defs>`, `<g>`, `<text>`,
 *   etc.) without imposing the CLI's 6-shape schema or fabricating missing ids;
 * - exposes `parseSafe()` which returns `[]` on incomplete/malformed XML while
 *   the user is actively editing so the VSCode extension never crashes.
 */
export class SvgOutlineParser {
  /**
   * Parses an SVG document and returns its root outline tree.
   * Throws `Error` on malformed/incomplete XML or non-`<svg>` root.
   */
  parse(xml: string): SvgOutlineNode {
    const state: ParseState = {
      source: xml,
      index: xml.charCodeAt(0) === 0xfeff ? 1 : 0,
    };
    SvgOutlineParser.#skipMisc(state);
    if (state.index >= xml.length || xml.charAt(state.index) !== '<') {
      throw new Error('missing root element');
    }
    const root = SvgOutlineParser.#parseElement(state);
    SvgOutlineParser.#skipMisc(state);
    if (state.index < xml.length) {
      throw new Error('unexpected trailing content');
    }
    if (root.localTagName.toLowerCase() !== 'svg') {
      throw new Error(`root element is <${root.tagName}>, expected <svg>`);
    }
    return root;
  }

  /**
   * Fault-tolerant wrapper for live editing: returns `[root]` on valid SVG, or
   * `[]` whenever the XML is incomplete or invalid.
   */
  parseSafe(xml: string): readonly SvgOutlineNode[] {
    if (xml.trim().length === 0) {
      return [];
    }
    try {
      return [this.parse(xml)];
    } catch {
      return [];
    }
  }

  static #skipMisc(state: ParseState): void {
    for (;;) {
      SvgOutlineParser.#skipWhitespace(state);
      const { source, index } = state;
      if (source.startsWith('<?', index)) {
        SvgOutlineParser.#skipProcessingInstruction(state);
      } else if (source.startsWith('<!--', index)) {
        SvgOutlineParser.#skipComment(state);
      } else if (source.startsWith('<!DOCTYPE', index) || source.startsWith('<!doctype', index)) {
        SvgOutlineParser.#skipDoctype(state);
      } else {
        return;
      }
    }
  }

  static #skipWhitespace(state: ParseState): void {
    while (state.index < state.source.length && WHITESPACE.test(state.source.charAt(state.index))) {
      state.index += 1;
    }
  }

  static #readName(state: ParseState): string {
    const { source } = state;
    if (state.index >= source.length || !NAME_START.test(source.charAt(state.index))) {
      throw new Error('expected XML name');
    }
    const start = state.index;
    while (state.index < source.length && NAME_CHAR.test(source.charAt(state.index))) {
      state.index += 1;
    }
    return source.slice(start, state.index);
  }

  static #skipProcessingInstruction(state: ParseState): void {
    const end = state.source.indexOf('?>', state.index + 2);
    if (end < 0) {
      throw new Error('unterminated processing instruction');
    }
    state.index = end + 2;
  }

  static #skipComment(state: ParseState): void {
    const end = state.source.indexOf('-->', state.index + 4);
    if (end < 0) {
      throw new Error('unterminated comment');
    }
    state.index = end + 3;
  }

  static #skipDoctype(state: ParseState): void {
    const { source } = state;
    let depth = 0;
    let index = state.index + '<!DOCTYPE'.length;
    while (index < source.length) {
      const ch = source.charAt(index);
      if (ch === '[') {
        depth += 1;
      } else if (ch === ']') {
        depth -= 1;
      } else if (ch === '>' && depth <= 0) {
        state.index = index + 1;
        return;
      }
      index += 1;
    }
    throw new Error('unterminated DOCTYPE');
  }

  static #skipCdata(state: ParseState): void {
    const end = state.source.indexOf(']]>', state.index + '<![CDATA['.length);
    if (end < 0) {
      throw new Error('unterminated CDATA');
    }
    state.index = end + 3;
  }

  static #parseElement(state: ParseState): SvgOutlineNode {
    const { source } = state;
    const startOffset = state.index;
    state.index += 1; // '<'
    if (source.charAt(state.index) === '/') {
      throw new Error('unexpected closing tag');
    }

    const selectionStartOffset = state.index;
    const tagName = SvgOutlineParser.#readName(state);
    const selectionEndOffset = state.index;
    let id: string | null = null;
    const seenAttributes = new Set<string>();

    for (;;) {
      SvgOutlineParser.#skipWhitespace(state);
      const ch = source.charAt(state.index);
      if (ch === '') {
        throw new Error(`unexpected EOF inside <${tagName}>`);
      }
      if (ch === '/') {
        if (source.charAt(state.index + 1) !== '>') {
          throw new Error(`expected '>' after '/' in <${tagName}>`);
        }
        state.index += 2;
        return new SvgOutlineNode(
          tagName,
          id,
          startOffset,
          state.index,
          selectionStartOffset,
          selectionEndOffset,
        );
      }
      if (ch === '>') {
        state.index += 1;
        break;
      }
      const attrName = SvgOutlineParser.#readName(state);
      SvgOutlineParser.#skipWhitespace(state);
      if (source.charAt(state.index) !== '=') {
        throw new Error(`expected '=' after attribute ${attrName}`);
      }
      state.index += 1;
      SvgOutlineParser.#skipWhitespace(state);
      const quote = source.charAt(state.index);
      if (quote !== '"' && quote !== "'") {
        throw new Error(`expected quoted value for ${attrName}`);
      }
      state.index += 1;
      const valueEnd = source.indexOf(quote, state.index);
      if (valueEnd < 0) {
        throw new Error(`unterminated attribute ${attrName}`);
      }
      const rawValue = source.slice(state.index, valueEnd);
      state.index = valueEnd + 1;
      if (seenAttributes.has(attrName)) {
        throw new Error(`duplicate attribute ${attrName}`);
      }
      seenAttributes.add(attrName);
      if (attrName === 'id') {
        const trimmed = rawValue.trim();
        id = trimmed.length > 0 ? trimmed : null;
      }
    }

    const children: SvgOutlineNode[] = [];
    for (;;) {
      const ch = source.charAt(state.index);
      if (ch === '') {
        throw new Error(`unexpected EOF, expected </${tagName}>`);
      }
      if (ch === '<') {
        if (source.startsWith('</', state.index)) {
          state.index += 2;
          const closingName = SvgOutlineParser.#readName(state);
          SvgOutlineParser.#skipWhitespace(state);
          if (source.charAt(state.index) !== '>') {
            throw new Error(`expected '>' in </${closingName}>`);
          }
          state.index += 1;
          if (closingName !== tagName) {
            throw new Error(`mismatched closing tag </${closingName}>, expected </${tagName}>`);
          }
          const node = new SvgOutlineNode(
            tagName,
            id,
            startOffset,
            state.index,
            selectionStartOffset,
            selectionEndOffset,
          );
          for (const child of children) {
            node.appendChild(child);
          }
          return node;
        }
        if (source.startsWith('<!--', state.index)) {
          SvgOutlineParser.#skipComment(state);
          continue;
        }
        if (source.startsWith('<![CDATA[', state.index)) {
          SvgOutlineParser.#skipCdata(state);
          continue;
        }
        if (source.startsWith('<?', state.index)) {
          SvgOutlineParser.#skipProcessingInstruction(state);
          continue;
        }
        if (source.startsWith('<!', state.index)) {
          throw new Error('unexpected declaration inside element');
        }
        children.push(SvgOutlineParser.#parseElement(state));
        continue;
      }
      const nextTag = source.indexOf('<', state.index);
      state.index = nextTag < 0 ? source.length : nextTag;
    }
  }
}
