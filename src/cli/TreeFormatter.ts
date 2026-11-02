import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Shape } from '../domain/Shape.ts';

/**
 * Renders the `tree` display: the document structure with key geometry
 * inlined on every label (design contract §5.4 / §6).
 *
 * Layout rules:
 * - the document root is printed as `svg (WxH)`;
 * - `tree <id>` prints that shape as the subtree root as `<label>` plus two
 *   spaces and its geometry summary (no padding on the root line);
 * - every child line is `<ancestor indents><connector><label><padding><geometry>`
 *   with connectors `├── ` / `└── ` and per-level indents `│   ` / `    `;
 * - siblings are aligned: the label column of one parent's children is
 *   `max(label length) + 2`, so the geometry summaries start on the same
 *   column; when a shape has no geometry summary no padding is added.
 *
 * The inline summary combines the polymorphic `Shape.treeGeometry()` with the
 * shape's presentation attributes (`fill`, `stroke`, `stroke-width`), keeping
 * the formatter free of any per-type branching.
 */
export class TreeFormatter {
  format(document: Document, rootId?: string): string {
    const lines: string[] = [];
    if (rootId === undefined) {
      lines.push(
        `svg (${NumberFormat.format(document.width)}x${NumberFormat.format(document.height)})`,
      );
      this.appendChildren(document.root, '', lines);
    } else {
      const root = document.require(rootId);
      const summary = TreeFormatter.summary(root);
      lines.push(summary.length === 0 ? root.label : `${root.label}  ${summary}`);
      if (root.isContainer) {
        this.appendChildren(root as Container, '', lines);
      }
    }
    return lines.join('\n');
  }

  private appendChildren(container: Container, prefix: string, lines: string[]): void {
    const children = container.children;
    let longestLabel = 0;
    for (const child of children) {
      longestLabel = Math.max(longestLabel, child.label.length);
    }
    const labelColumnWidth = longestLabel + 2;

    for (let index = 0; index < children.length; index += 1) {
      const child = children[index] as Shape;
      const isLast = index === children.length - 1;
      const connector = isLast ? '└── ' : '├── ';
      const summary = TreeFormatter.summary(child);
      let line = `${prefix}${connector}${child.label}`;
      if (summary.length > 0) {
        const padding = ' '.repeat(Math.max(0, labelColumnWidth - child.label.length));
        line += `${padding}${summary}`;
      }
      lines.push(line);
      if (child.isContainer) {
        this.appendChildren(child as Container, `${prefix}${isLast ? '    ' : '│   '}`, lines);
      }
    }
  }

  /** Geometry summary + presentation attributes, e.g. `x=0 ... fill=#fff`. */
  private static summary(shape: Shape): string {
    const parts: string[] = [];
    const geometry = shape.treeGeometry();
    if (geometry.length > 0) {
      parts.push(geometry);
    }
    for (const [name, value] of shape.presentationEntries) {
      parts.push(`${name}=${value}`);
    }
    return parts.join(' ');
  }
}
