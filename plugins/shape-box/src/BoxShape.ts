import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import { Container } from '../../../src/kernel/domain/Container.ts';
import type { AttributeEntry, Shape } from '../../../src/kernel/domain/Shape.ts';

/**
 * Composite `box` container (`<g id="<id>" data-kind="box">`) owning two
 * required internal subparts: `<id>-rect` and `<id>-label`.
 *
 * Enforces composite invariants polymorphically without modifying the kernel:
 * - `extraSvgAttributes()` emits `data-kind="box"` during SVG serialization;
 * - `canUngroup()` returns `false` so `ungroup` throws `cannot ungroup composite shape: <id>`;
 * - `validateChildRemoval()` blocks `delete`/`addto`/`group` from detaching required parts;
 * - encapsulates subpart mutations behind `setBoxFill`/`setBoxLabel` public methods.
 */
export class BoxShape extends Container {
  static readonly KIND = 'box';

  constructor(id: string) {
    super(id);
  }

  get rectPartId(): string {
    return `${this.id}-rect`;
  }

  get labelPartId(): string {
    return `${this.id}-label`;
  }

  override get typeName(): string {
    return 'g';
  }

  override get shapeKind(): string {
    return BoxShape.KIND;
  }

  override canUngroup(): boolean {
    return false;
  }

  override validateChildRemoval(child: Shape): void {
    if (child.id === this.rectPartId || child.id === this.labelPartId) {
      throw new CommandError(
        `cannot detach required part "${child.id}" from composite shape: ${this.id}`,
      );
    }
  }

  override extraSvgAttributes(): readonly AttributeEntry[] {
    return [['data-kind', BoxShape.KIND]];
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [];
  }

  override treeGeometry(): string {
    return '';
  }

  override showDetailLines(): readonly string[] {
    return [`kind=${BoxShape.KIND}`];
  }

  /** Returns the required internal `<rect>` child. */
  getRectPart(): Shape {
    const part = this.children.find((child) => child.id === this.rectPartId);
    if (part === undefined) {
      throw new CommandError(`corrupted composite shape ${this.id}: missing ${this.rectPartId}`);
    }
    return part;
  }

  /** Returns the required internal `<text>` child. */
  getLabelPart(): Shape {
    const part = this.children.find((child) => child.id === this.labelPartId);
    if (part === undefined) {
      throw new CommandError(`corrupted composite shape ${this.id}: missing ${this.labelPartId}`);
    }
    return part;
  }

  /** Domain-semantic fill propagation to the internal rectangle subpart. */
  setBoxFill(value: string): void {
    this.getRectPart().setAttribute('fill', value);
  }

  readBoxFill(): string | undefined {
    return this.getRectPart().readAttribute('fill');
  }

  /** Domain-semantic label rewrite on the internal text subpart. */
  setBoxLabel(value: string): void {
    this.getLabelPart().setAttribute('text', value);
  }

  readBoxLabel(): string | undefined {
    return this.getLabelPart().readAttribute('text');
  }

  protected override setOwnAttribute(_name: string, _value: string): boolean {
    return false;
  }

  protected override readOwnAttribute(_name: string): string | undefined {
    return undefined;
  }

  protected override createClone(): BoxShape {
    // Children are cloned recursively by `Container.clone()`.
    return new BoxShape(this.id);
  }
}
