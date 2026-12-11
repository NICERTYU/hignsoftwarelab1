import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import type { Shape } from '../domain/Shape.ts';
import type { SvgWriterPort } from './SvgWriterPort.ts';

const INDENT = '  ';

/**
 * Polymorphic SVG serialiser (`SvgWriterPort`).
 *
 * Emits `id`, optional `shape.extraSvgAttributes()` (e.g. `data-kind="box"`),
 * `shape.geometryEntries()`, and `shape.presentationEntries` without knowing
 * concrete shape classes.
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

    const content = shape.readAttribute('text');
    if (content !== undefined) {
      lines.push(`${indent}${openTag}>${SvgWriter.#escapeText(content)}</${tag}>`);
      return;
    }
    lines.push(`${indent}${openTag}/>`);
  }

  /** `id`, then extra SVG attributes (e.g. `data-kind`), geometry, then presentation. */
  static #formatAttributes(shape: Shape): string {
    const parts: string[] = [`id="${SvgWriter.#escapeAttribute(shape.id)}"`];
    for (const [name, value] of shape.extraSvgAttributes()) {
      parts.push(`${name}="${SvgWriter.#escapeAttribute(value)}"`);
    }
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
