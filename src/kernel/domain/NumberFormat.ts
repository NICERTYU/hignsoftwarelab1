import { CommandError } from './CommandError.ts';

/** Strict finite decimal literal: optional sign, digits with optional fraction. */
const NUMBER_PATTERN = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** Numbers are rounded to at most six fractional digits to suppress float noise. */
const PRECISION = 1e6;

/**
 * Formatting and parsing of SVG numeric attributes.
 *
 * Keeps `0.1 + 0.2` from leaking `0.30000000000000004` into `tree`/`show`/SVG
 * output and guarantees `-0` is normalised to `0`.
 */
export class NumberFormat {
  /** Parses a finite decimal literal or throws `CommandError('invalid number: <raw>')`. */
  static parse(raw: string): number {
    const trimmed = raw.trim();
    if (!NUMBER_PATTERN.test(trimmed)) {
      throw new CommandError(`invalid number: ${raw}`);
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value)) {
      throw new CommandError(`invalid number: ${raw}`);
    }
    return Object.is(value, -0) ? 0 : value;
  }

  /** Formats a number with up to six fractional digits and no trailing zeroes. */
  static format(value: number): string {
    if (!Number.isFinite(value)) {
      throw new CommandError(`invalid number: ${String(value)}`);
    }
    const rounded = Math.round(value * PRECISION) / PRECISION;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    if (Number.isInteger(normalized)) {
      return String(normalized);
    }
    return normalized.toFixed(6).replace(/0+$/, '').replace(/\.$/, '');
  }

  /** Formats a coordinate pair as `(x,y)`. */
  static point(x: number, y: number): string {
    return `(${NumberFormat.format(x)},${NumberFormat.format(y)})`;
  }
}
