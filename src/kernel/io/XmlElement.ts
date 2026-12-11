import type { SvgElementNode } from '../extensions/SvgElementNode.ts';

/**
 * A minimal XML element produced by `XmlParser`.
 * Implements the public `SvgElementNode` view exposed to `ShapeProvider` plugins.
 */
export class XmlElement implements SvgElementNode {
  readonly #name: string;
  readonly #attributes = new Map<string, string>();
  readonly #children: XmlElement[] = [];
  #text = '';

  constructor(name: string) {
    this.#name = name;
  }

  get name(): string {
    return this.#name;
  }

  get attributeNames(): readonly string[] {
    return [...this.#attributes.keys()];
  }

  get children(): readonly XmlElement[] {
    return this.#children;
  }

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
