/**
 * Read-only structural view of an XML element exposed to `ShapeProvider.deserialize`
 * so plugins depend only on kernel extension interfaces, never on `kernel/io` internals.
 */
export interface SvgElementNode {
  readonly name: string;
  readonly attributeNames: readonly string[];
  readonly children: readonly SvgElementNode[];
  readonly text: string;
  getAttribute(name: string): string | undefined;
}
