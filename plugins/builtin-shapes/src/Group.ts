import { CommandError } from '../../../src/kernel/domain/CommandError.ts';
import { Container } from '../../../src/kernel/domain/Container.ts';
import type { AttributeEntry } from '../../../src/kernel/domain/Shape.ts';

/** A `<g>` group: a pure composite node. */
export class Group extends Container {
  static readonly typeId = 'g';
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
    return new Group(this.id);
  }

  static create(id: string, args: readonly string[]): Group {
    if (args.length !== 0) {
      throw new CommandError(Group.USAGE);
    }
    return new Group(id);
  }
}
