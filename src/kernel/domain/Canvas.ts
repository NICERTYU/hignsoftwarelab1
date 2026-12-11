import { Container } from './Container.ts';
import type { AttributeEntry } from './Shape.ts';

/**
 * The document root (`<svg>`).
 *
 * The canvas is a container so top-level shapes share the same parent type as
 * nested ones, but it is deliberately not addressable in the id index.
 */
export class Canvas extends Container {
  constructor() {
    super('svg');
  }

  override get typeName(): string {
    return 'svg';
  }

  override get label(): string {
    return 'svg';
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

  protected override createClone(): Canvas {
    return new Canvas();
  }

  override translate(_dx: number, _dy: number): void {
    // The canvas itself carries no transform.
  }

  override scaleGeometry(_factor: number): void {
    // The canvas itself carries no transform.
  }
}
