import { CommandError } from '../domain/CommandError.ts';
import { XmlElement } from './XmlElement.ts';

/** Mutable cursor over the source text; one fresh state per `parse` call. */
interface ParseState {
  readonly source: string;
  index: number;
}

/** Named XML entities understood by the parser (the five predefined ones). */
const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
]);

const NAME_START = /[A-Za-z_:]/;
const NAME_CHAR = /[A-Za-z0-9_:.\-]/;
const WHITESPACE = /[ \t\r\n]/;
const DECIMAL_REFERENCE = /^[0-9]+$/;
const HEX_REFERENCE = /^[0-9A-Fa-f]+$/;

/**
 * A small, strict XML parser: enough XML for SVG files and nothing more.
 *
 * Supported: XML declaration and processing instructions (skipped), comments,
 * DOCTYPE (skipped), self-closing elements, single/double quoted attributes,
 * CDATA sections and entity references (`&amp;`, `&lt;`, `&gt;`, `&quot;`,
 * `&apos;`, `&#nn;`, `&#xhh;`).
 *
 * Every malformed input raises `CommandError('invalid svg: <detail>')`, the
 * single error prefix required for `read` failures by the design contract.
 */
export class XmlParser {
  /** Parses a complete document and returns its root element. */
  parse(xml: string): XmlElement {
    const source = xml.charCodeAt(0) === 0xfeff ? xml.slice(1) : xml;
    const state: ParseState = { source, index: 0 };
    XmlParser.skipMisc(state);
    if (state.index >= source.length) {
      XmlParser.fail('missing root element');
    }
    if (source.charAt(state.index) !== '<') {
      XmlParser.fail('expected root element');
    }
    const root = XmlParser.parseElement(state);
    XmlParser.skipMisc(state);
    if (state.index < source.length) {
      XmlParser.fail('unexpected content after root element');
    }
    return root;
  }

  private static fail(detail: string): never {
    throw new CommandError(`invalid svg: ${detail}`);
  }

  /** Skips whitespace, processing instructions, comments and DOCTYPE. */
  private static skipMisc(state: ParseState): void {
    for (;;) {
      XmlParser.skipWhitespace(state);
      const source = state.source;
      if (source.startsWith('<?', state.index)) {
        XmlParser.skipProcessingInstruction(state);
      } else if (source.startsWith('<!--', state.index)) {
        XmlParser.skipComment(state);
      } else if (source.startsWith('<!DOCTYPE', state.index)) {
        XmlParser.skipDoctype(state);
      } else {
        return;
      }
    }
  }

  private static skipWhitespace(state: ParseState): void {
    while (WHITESPACE.test(state.source.charAt(state.index))) {
      state.index += 1;
    }
  }

  private static readName(state: ParseState, what: string): string {
    const source = state.source;
    if (!NAME_START.test(source.charAt(state.index))) {
      XmlParser.fail(`expected ${what}`);
    }
    const start = state.index;
    while (NAME_CHAR.test(source.charAt(state.index))) {
      state.index += 1;
    }
    return source.slice(start, state.index);
  }

  private static skipProcessingInstruction(state: ParseState): void {
    const end = state.source.indexOf('?>', state.index + 2);
    if (end < 0) {
      XmlParser.fail('unterminated processing instruction');
    }
    state.index = end + 2;
  }

  private static skipComment(state: ParseState): void {
    const end = state.source.indexOf('-->', state.index + 4);
    if (end < 0) {
      XmlParser.fail('unterminated comment');
    }
    state.index = end + 3;
  }

  private static skipDoctype(state: ParseState): void {
    const source = state.source;
    let depth = 0;
    let index = state.index + '<!DOCTYPE'.length;
    while (index < source.length) {
      const character = source.charAt(index);
      if (character === '[') {
        depth += 1;
      } else if (character === ']') {
        depth -= 1;
      } else if (character === '>' && depth <= 0) {
        state.index = index + 1;
        return;
      }
      index += 1;
    }
    XmlParser.fail('unterminated DOCTYPE declaration');
  }

  private static readCdata(state: ParseState): string {
    const contentStart = state.index + '<![CDATA['.length;
    const end = state.source.indexOf(']]>', contentStart);
    if (end < 0) {
      XmlParser.fail('unterminated CDATA section');
    }
    state.index = end + 3;
    return state.source.slice(contentStart, end);
  }

  /**
   * Parses one element, assuming `state.index` points at its opening `<`.
   * Recurses for nested elements; returns after the matching closing tag
   * (or immediately for a self-closing tag).
   */
  private static parseElement(state: ParseState): XmlElement {
    const source = state.source;
    state.index += 1; // consume '<'
    if (source.charAt(state.index) === '/') {
      XmlParser.fail('unexpected closing tag');
    }
    const name = XmlParser.readName(state, 'element name');
    const element = new XmlElement(name);

    for (;;) {
      XmlParser.skipWhitespace(state);
      const character = source.charAt(state.index);
      if (character === '') {
        XmlParser.fail(`unexpected end of input in <${name}>`);
      }
      if (character === '/') {
        if (source.charAt(state.index + 1) !== '>') {
          XmlParser.fail(`expected '>' after '/' in <${name}>`);
        }
        state.index += 2;
        return element;
      }
      if (character === '>') {
        state.index += 1;
        break;
      }
      const attributeName = XmlParser.readName(state, `attribute name in <${name}>`);
      XmlParser.skipWhitespace(state);
      if (source.charAt(state.index) !== '=') {
        XmlParser.fail(`expected '=' after attribute ${attributeName} in <${name}>`);
      }
      state.index += 1;
      XmlParser.skipWhitespace(state);
      const quote = source.charAt(state.index);
      if (quote !== '"' && quote !== "'") {
        XmlParser.fail(`expected quoted value for attribute ${attributeName} in <${name}>`);
      }
      state.index += 1;
      const valueEnd = source.indexOf(quote, state.index);
      if (valueEnd < 0) {
        XmlParser.fail(`unterminated value for attribute ${attributeName} in <${name}>`);
      }
      const rawValue = source.slice(state.index, valueEnd);
      state.index = valueEnd + 1;
      if (element.getAttribute(attributeName) !== undefined) {
        XmlParser.fail(`duplicate attribute ${attributeName} on <${name}>`);
      }
      element.setAttribute(attributeName, XmlParser.decodeEntities(rawValue));
    }

    for (;;) {
      const character = source.charAt(state.index);
      if (character === '') {
        XmlParser.fail(`unexpected end of input, expected </${name}>`);
      }
      if (character === '<') {
        if (source.startsWith('</', state.index)) {
          state.index += 2;
          const closingName = XmlParser.readName(state, 'closing tag name');
          XmlParser.skipWhitespace(state);
          if (source.charAt(state.index) !== '>') {
            XmlParser.fail(`expected '>' in closing tag </${closingName}>`);
          }
          state.index += 1;
          if (closingName !== name) {
            XmlParser.fail(`mismatched closing tag </${closingName}>, expected </${name}>`);
          }
          return element;
        }
        if (source.startsWith('<!--', state.index)) {
          XmlParser.skipComment(state);
          continue;
        }
        if (source.startsWith('<![CDATA[', state.index)) {
          element.appendText(XmlParser.readCdata(state));
          continue;
        }
        if (source.startsWith('<?', state.index)) {
          XmlParser.skipProcessingInstruction(state);
          continue;
        }
        if (source.startsWith('<!', state.index)) {
          XmlParser.fail(`unexpected markup declaration inside <${name}>`);
        }
        element.appendChild(XmlParser.parseElement(state));
        continue;
      }
      const nextTag = source.indexOf('<', state.index);
      const textEnd = nextTag < 0 ? source.length : nextTag;
      element.appendText(XmlParser.decodeEntities(source.slice(state.index, textEnd)));
      state.index = textEnd;
    }
  }

  private static decodeEntities(raw: string): string {
    if (!raw.includes('&')) {
      return raw;
    }
    let decoded = '';
    let index = 0;
    while (index < raw.length) {
      const ampersand = raw.indexOf('&', index);
      if (ampersand < 0) {
        decoded += raw.slice(index);
        break;
      }
      decoded += raw.slice(index, ampersand);
      const semicolon = raw.indexOf(';', ampersand + 1);
      if (semicolon < 0) {
        XmlParser.fail('unterminated entity reference');
      }
      const reference = raw.slice(ampersand + 1, semicolon);
      decoded += XmlParser.decodeEntity(reference);
      index = semicolon + 1;
    }
    return decoded;
  }

  private static decodeEntity(reference: string): string {
    const named = NAMED_ENTITIES.get(reference);
    if (named !== undefined) {
      return named;
    }
    let codePoint: number | undefined;
    if (reference.startsWith('#x') || reference.startsWith('#X')) {
      const digits = reference.slice(2);
      if (HEX_REFERENCE.test(digits)) {
        codePoint = Number.parseInt(digits, 16);
      }
    } else if (reference.startsWith('#')) {
      const digits = reference.slice(1);
      if (DECIMAL_REFERENCE.test(digits)) {
        codePoint = Number.parseInt(digits, 10);
      }
    }
    if (
      codePoint === undefined ||
      !Number.isInteger(codePoint) ||
      codePoint <= 0 ||
      codePoint > 0x10ffff ||
      (codePoint >= 0xd800 && codePoint <= 0xdfff)
    ) {
      XmlParser.fail(`invalid entity reference "&${reference};"`);
    }
    return String.fromCodePoint(codePoint);
  }
}
