import type { Container } from '../domain/Container.ts';
import type { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Shape } from '../domain/Shape.ts';
import type { TreeNodeContext } from '../extensions/TreeDecorator.ts';
import { TreeDecoratorRegistry } from '../registry/TreeDecoratorRegistry.ts';

/**
 * Renders the `tree` display and applies registered `TreeDecorator` plugins
 * (Extension Point 3) at the end of each line.
 *
 * When zero decorators are registered (or none emit tags), the output is
 * byte-for-byte identical to Phase 1's baseline. Adding any new `TreeDecorator`
 * requires zero modifications to this class or the kernel.
 */
export class TreeFormatter {
  readonly #decorators: TreeDecoratorRegistry;

  constructor(decorators: TreeDecoratorRegistry = new TreeDecoratorRegistry()) {
    this.#decorators = decorators;
  }

  format(document: Document, rootId?: string): string {
    const lines: string[] = [];
    if (rootId === undefined) {
      const rootBase = `svg (${NumberFormat.format(document.width)}x${NumberFormat.format(document.height)})`;
      lines.push(this.#decorateLine(rootBase, { document, shape: document.root, isRoot: true }));
      this.#appendChildren(document, document.root, '', lines);
    } else {
      const root = document.require(rootId);
      const summary = TreeFormatter.#summary(root);
      const rootBase = summary.length === 0 ? root.label : `${root.label}  ${summary}`;
      lines.push(this.#decorateLine(rootBase, { document, shape: root, isRoot: false }));
      if (root.isContainer) {
        this.#appendChildren(document, root as Container, '', lines);
      }
    }
    return lines.join('\n');
  }

  #appendChildren(document: Document, container: Container, prefix: string, lines: string[]): void {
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
      const summary = TreeFormatter.#summary(child);
      let line = `${prefix}${connector}${child.label}`;
      if (summary.length > 0) {
        const padding = ' '.repeat(Math.max(0, labelColumnWidth - child.label.length));
        line += `${padding}${summary}`;
      }
      lines.push(this.#decorateLine(line, { document, shape: child, isRoot: false }));
      if (child.isContainer) {
        this.#appendChildren(
          document,
          child as Container,
          `${prefix}${isLast ? '    ' : '│   '}`,
          lines,
        );
      }
    }
  }

  #decorateLine(baseLine: string, context: TreeNodeContext): string {
    const decorators = this.#decorators.list();
    if (decorators.length === 0) {
      return baseLine;
    }
    const tags: string[] = [];
    for (const decorator of decorators) {
      const raw = decorator.decorate(context);
      if (raw !== undefined && raw !== null) {
        const trimmed = raw.trim();
        if (trimmed.length > 0) {
          tags.push(trimmed);
        }
      }
    }
    return tags.length === 0 ? baseLine : `${baseLine} ${tags.join(' ')}`;
  }

  static #summary(shape: Shape): string {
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
