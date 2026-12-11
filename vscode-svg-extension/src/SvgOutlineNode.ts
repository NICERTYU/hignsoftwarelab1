/**
 * A single SVG element node produced by `SvgOutlineParser` with exact UTF-16
 * source offsets so VSCode's `DocumentSymbolProvider` can map it to ranges.
 */
export class SvgOutlineNode {
  readonly tagName: string;
  readonly id: string | null;
  readonly startOffset: number;
  readonly endOffset: number;
  readonly selectionStartOffset: number;
  readonly selectionEndOffset: number;
  readonly #children: SvgOutlineNode[] = [];

  constructor(
    tagName: string,
    id: string | null,
    startOffset: number,
    endOffset: number,
    selectionStartOffset: number,
    selectionEndOffset: number,
  ) {
    this.tagName = tagName;
    this.id = id;
    this.startOffset = startOffset;
    this.endOffset = endOffset;
    this.selectionStartOffset = selectionStartOffset;
    this.selectionEndOffset = selectionEndOffset;
  }

  /** Local element tag name without namespace prefix (e.g. `svg:rect` -> `rect`). */
  get localTagName(): string {
    const colon = this.tagName.indexOf(':');
    return colon < 0 ? this.tagName : this.tagName.slice(colon + 1);
  }

  /** Display name required by A.2: `<tag>#<id>` when id exists, else `<tag>`. */
  get displayName(): string {
    return this.id !== null && this.id.length > 0
      ? `${this.localTagName}#${this.id}`
      : this.localTagName;
  }

  get children(): readonly SvgOutlineNode[] {
    return this.#children;
  }

  appendChild(child: SvgOutlineNode): void {
    this.#children.push(child);
  }
}
