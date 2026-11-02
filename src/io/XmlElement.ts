/**
 * A minimal XML element produced by `XmlParser`.
 *
 * Text representation: XML text nodes are flattened into `text`, the
 * concatenation of the character data appearing directly inside this element
 * (including CDATA sections, entities already decoded). Element children keep
 * their document order in `children`. This is sufficient for SVG, where the
 * only meaningful character data is the content of `<text>` elements and
 * mixed content (`<text>a<b/>c</text>`) is not read by the reader; keeping the
 * node API this small avoids introducing a second node class.
 *
 * Attribute insertion order is preserved so that parsed input can be inspected
 * (and, where relevant, re-serialised) without losing information.
 */
export class XmlElement {
  readonly #name: string;
  readonly #attributes = new Map<string, string>();
  readonly #children: XmlElement[] = [];
  #text = '';

  constructor(name: string) {
    this.#name = name;
  }

  /** Tag name, including any namespace prefix (e.g. `svg:rect`). */
  get name(): string {
    return this.#name;
  }

  /** Attribute names in document order. */
  get attributeNames(): readonly string[] {
    return [...this.#attributes.keys()];
  }

  /** Element children in document order. */
  get children(): readonly XmlElement[] {
    return this.#children;
  }

  /** Character data directly inside this element, undecoded entities resolved. */
  get text(): string {
    return this.#text;
  }

  getAttribute(name: string): string | undefined {
    return this.#attributes.get(name);
  }

  /** @internal Called by `XmlParser` only. */
  setAttribute(name: string, value: string): void {
    this.#attributes.set(name, value);
  }

  /** @internal Called by `XmlParser` only. */
  appendChild(child: XmlElement): void {
    this.#children.push(child);
  }

  /** @internal Called by `XmlParser` only. */
  appendText(text: string): void {
    this.#text += text;
  }
}
