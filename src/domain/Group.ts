import { CommandError } from './CommandError.ts';
import { Container } from './Container.ts';
import type { AttributeEntry } from './Shape.ts';

/**
 * A `<g>` group: a pure composite node.
 *
 * It contributes no geometry of its own; `translate` / `scaleGeometry` /
 * `clone` are inherited from `Container`, which applies them recursively to
 * the children (Composite pattern). Only presentation attributes are settable.
 */
export class Group extends Container {
  /** SVG element name, also the registry key in `ShapeFactory`. */
  static readonly typeId = 'g';
  /** A group has no required params (only the optional `in <id>` clause). */
  static readonly minimumArgumentCount = 0;

  private static readonly USAGE = 'usage: create g <id> [in <containerId>]';

  constructor(id: string) {
    super(id);
  }

  override get typeName(): string {
    return 'g';
  }

  override geometryEntries(): readonly AttributeEntry[] {
    return [];
  }

  override treeGeometry(): string {
    return '';
  }

  override showDetailLines(): readonly string[] {
    return [];
  }

  protected override setOwnAttribute(_name: string, _value: string): boolean {
    return false;
  }

  protected override readOwnAttribute(_name: string): string | undefined {
    return undefined;
  }

  protected override createClone(): Group {
    // Children are copied by `Container.clone`, not here.
    return new Group(this.id);
  }

  /** Static factory side: a group takes no parameters of its own. */
  static create(id: string, args: readonly string[]): Group {
    if (args.length !== 0) {
      throw new CommandError(Group.USAGE);
    }
    return new Group(id);
  }
}
