/** Quoting helper used by `tree`, `show` and `set` command feedback. */
export class TextFormat {
  /** Wraps `value` in double quotes, escaping `\` and `"`. */
  static quote(value: string): string {
    return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
  }
}
