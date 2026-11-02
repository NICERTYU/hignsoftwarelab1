import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import type { SvgWriterPort } from './SvgWriterPort.ts';

/** One nesting level of the output. */
const INDENT = '  ';

/**
 * Serialises a document to the canonical SVG text defined by the contract:
 *
 * ```
 * <?xml version="1.0" encoding="UTF-8"?>
 * <svg xmlns="http://www.w3.org/2000/svg" width="400" height="200" viewBox="0 0 400 200">
 *   <g id="flow">
 *     <rect id="start" x="30" y="70" width="120" height="60" fill="#4a90d9"/>
 *   </g>
 * </svg>
 * ```
 *
 * Rules: 2-space indent, attribute order `id` -> geometry entries -> presentation
 * entries, leaves self-close (an empty `<g>` self-closes too), `<text>` carries
 * its content between the tags, attribute values/character data are XML-escaped,
 * and the file ends with a newline. Numbers are already formatted by the domain
 * (`NumberFormat`), so the writer never parses or rounds geometry.
 */
export class SvgWriter implements SvgWriterPort {
  serialize(document: Document): string {
    const width = NumberFormat.format(document.width);
    const height = NumberFormat.format(document.height);
    const lines: string[] = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    ];
    for (const child of document.root.children) {
      this.#writeShape(child, 1, lines);
    }
    lines.push('</svg>');
    return `${lines.join('\n')}\n`;
  }

  #writeShape(shape: Shape, depth: number, lines: string[]): void {
    const indent = INDENT.repeat(depth);
    const tag = shape.typeName;
    const openTag = `<${tag} ${SvgWriter.#formatAttributes(shape)}`;

    if (shape.isContainer) {
      const children = (shape as Container).children;
      if (children.length === 0) {
        lines.push(`${indent}${openTag}/>`);
        return;
      }
      lines.push(`${indent}${openTag}>`);
      for (const child of children) {
        this.#writeShape(child, depth + 1, lines);
      }
      lines.push(`${indent}</${tag}>`);
      return;
    }

    // `text` content is stored as the shape attribute `text`; every other
    // shape reports `undefined` for it (so this stays polymorphic).
    const content = shape.readAttribute('text');
    if (content !== undefined) {
      lines.push(`${indent}${openTag}>${SvgWriter.#escapeText(content)}</${tag}>`);
      return;
    }
    lines.push(`${indent}${openTag}/>`);
  }

  /** `id` first, then geometry entries, then fill/stroke/stroke-width. */
  static #formatAttributes(shape: Shape): string {
    const parts: string[] = [`id="${SvgWriter.#escapeAttribute(shape.id)}"`];
    for (const [name, value] of shape.geometryEntries()) {
      parts.push(`${name}="${SvgWriter.#escapeAttribute(value)}"`);
    }
    for (const [name, value] of shape.presentationEntries) {
      parts.push(`${name}="${SvgWriter.#escapeAttribute(value)}"`);
    }
    return parts.join(' ');
  }

  static #escapeAttribute(value: string): string {
    return value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;');
  }

  static #escapeText(value: string): string {
    return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  }
}
