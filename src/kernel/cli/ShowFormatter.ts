import type { Shape } from '../domain/Shape.ts';

/** Renders the `show` display: one shape's parent and attribute details. */
export class ShowFormatter {
  format(shape: Shape): string {
    const parent = shape.parent;
    const parentLabel = parent === null ? 'svg' : parent.label;
    const lines = [`${shape.label}  parent=${parentLabel}`];
    for (const detail of shape.showLines()) {
      lines.push(`  ${detail}`);
    }
    return lines.join('\n');
  }
}
