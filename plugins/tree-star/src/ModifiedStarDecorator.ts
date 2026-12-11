import type { Container } from '../../../src/kernel/domain/Container.ts';
import type { Document } from '../../../src/kernel/domain/Document.ts';
import { NumberFormat } from '../../../src/kernel/domain/NumberFormat.ts';
import type { Shape } from '../../../src/kernel/domain/Shape.ts';
import type { DocumentLifecycleEvent } from '../../../src/kernel/extensions/DocumentLifecycleEvent.ts';
import type {
  TreeDecorator,
  TreeNodeContext,
} from '../../../src/kernel/extensions/TreeDecorator.ts';

interface DocumentBaseline {
  readonly canvasKey: string;
  readonly shapeFingerprints: ReadonlyMap<string, string>;
}

/**
 * `modified-star` `TreeDecorator`: appends `*` to lines with unsaved changes.
 *
 * All mutable state (`#baseline`, `#dirtyIds`, `#rootDirty`) is strictly
 * encapsulated in instance fields (zero module-level variables).
 *
 * Semantics (ADR-003):
 * - Content-baseline comparison: `read` and `save` snapshot the clean baseline
 *   (`init` baselines the fresh empty canvas so newly created shapes get `*`
 *   immediately); editing marks changed nodes `*`, `save` clears `*`, and
 *   `undo` returning to the saved state automatically clears `*`.
 * - Ancestor propagation: root `svg` line receives `*` whenever the document
 *   differs from baseline; intermediate containers are NOT marked when only a
 *   leaf descendant's attributes change, keeping the tree uncluttered.
 * - Priority `100`: renders after structural annotations such as `(box)` (`10`).
 */
export class ModifiedStarDecorator implements TreeDecorator {
  readonly name = 'modified-star';
  readonly priority = 100;

  #baseline: DocumentBaseline | null = null;
  readonly #dirtyIds = new Set<string>();
  #rootDirty = false;

  /** Updates internal dirty state in response to a document lifecycle event. */
  handleDocumentEvent(event: DocumentLifecycleEvent): void {
    if (event.type === 'init' || event.type === 'read' || event.type === 'save') {
      this.#baseline = ModifiedStarDecorator.#captureBaseline(event.document);
      this.#dirtyIds.clear();
      this.#rootDirty = false;
      return;
    }
    this.#recomputeDirty(event.document);
  }

  decorate(context: TreeNodeContext): string | null {
    if (context.isRoot) {
      return this.#rootDirty ? '*' : null;
    }
    return this.#dirtyIds.has(context.shape.id) ? '*' : null;
  }

  /** Read-only diagnostic view of currently dirty shape ids (for unit tests). */
  get dirtyShapeIds(): ReadonlySet<string> {
    return this.#dirtyIds;
  }

  get isRootDirty(): boolean {
    return this.#rootDirty;
  }

  #recomputeDirty(document: Document): void {
    this.#dirtyIds.clear();
    if (this.#baseline === null) {
      this.#baseline = ModifiedStarDecorator.#captureBaseline(document);
      this.#rootDirty = false;
      return;
    }

    const current = ModifiedStarDecorator.#captureBaseline(document);
    let anyChanged = current.canvasKey !== this.#baseline.canvasKey;

    for (const [id, fingerprint] of current.shapeFingerprints) {
      const savedFingerprint = this.#baseline.shapeFingerprints.get(id);
      if (savedFingerprint !== fingerprint) {
        this.#dirtyIds.add(id);
        anyChanged = true;
      }
    }

    if (!anyChanged && current.shapeFingerprints.size !== this.#baseline.shapeFingerprints.size) {
      anyChanged = true;
    } else if (!anyChanged) {
      for (const savedId of this.#baseline.shapeFingerprints.keys()) {
        if (!current.shapeFingerprints.has(savedId)) {
          anyChanged = true;
          break;
        }
      }
    }

    this.#rootDirty = anyChanged;
  }

  static #captureBaseline(document: Document): DocumentBaseline {
    const fingerprints = new Map<string, string>();
    const visit = (container: Container): void => {
      for (const child of container.children) {
        fingerprints.set(child.id, ModifiedStarDecorator.#fingerprintOf(child));
        if (child.isContainer) {
          visit(child as Container);
        }
      }
    };
    visit(document.root);
    return {
      canvasKey: `${NumberFormat.format(document.width)}x${NumberFormat.format(document.height)}`,
      shapeFingerprints: fingerprints,
    };
  }

  static #fingerprintOf(shape: Shape): string {
    const parentId = shape.parent === null ? '' : shape.parent.label;
    const extra = shape.extraSvgAttributes().map(([k, v]) => `${k}=${v}`).join(';');
    const geom = shape.geometryEntries().map(([k, v]) => `${k}=${v}`).join(';');
    const pres = shape.presentationEntries.map(([k, v]) => `${k}=${v}`).join(';');
    const text = shape.readAttribute('text') ?? '';
    const children = shape.isContainer
      ? (shape as Container).children.map((c) => c.id).join(',')
      : '';
    return [
      parentId,
      shape.typeName,
      shape.shapeKind,
      extra,
      geom,
      pres,
      text,
      children,
    ].join('|');
  }
}
