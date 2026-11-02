/** Renders a text payload with quotes, escaping `\` and `"`. */
export class TextFormat {
  static quote(value: string): string {
    const escaped = value.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    return `"${escaped}"`;
  }
}
