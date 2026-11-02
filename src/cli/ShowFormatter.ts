import type { Shape } from '../domain/Shape.ts';

/**
 * Renders the `show` display: one shape's attribute details
 * (design contract §5.4 / §6).
 *
 * The header is `<label>  parent=<parentLabel>` with exactly two spaces; the
 * parent of a root-level shape is the canvas, whose label is `svg`. Every
 * detail line returned by `Shape.showLines()` is indented by two spaces.
 */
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
