import { CommandError } from './CommandError.ts';

/**
 * Parsing/formatting of the numeric values used by geometry attributes.
 *
 * Numbers are kept as JS numbers inside the model and rendered with at most
 * 6 fractional digits so that repeated scaling does not leak floating point
 * noise into the saved SVG (`99.99999999999` -> `100`).
 */
export class NumberFormat {
  private static readonly FRACTION_DIGITS = 6;

  static format(value: number): string {
    if (!Number.isFinite(value)) {
      throw new CommandError(`invalid number: ${String(value)}`);
    }
    let text = Number(value.toFixed(NumberFormat.FRACTION_DIGITS)).toString();
    if (text === '-0') {
      text = '0';
    }
    return text;
  }

  static parse(raw: string): number {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      throw new CommandError(`invalid number: ${raw}`);
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value)) {
      throw new CommandError(`invalid number: ${raw}`);
    }
    return value;
  }

  /** Renders a point as `(x,y)`; used by move feedback and tree output. */
  static point(x: number, y: number): string {
    return `(${NumberFormat.format(x)},${NumberFormat.format(y)})`;
  }
}
