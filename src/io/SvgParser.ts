import { CommandError } from '../domain/CommandError.ts';
import { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Container } from '../domain/Container.ts';
import type { Shape } from '../domain/Shape.ts';
import type { ShapeFactory } from '../domain/ShapeFactory.ts';
import { XmlElement } from './XmlElement.ts';
import { XmlParser } from './XmlParser.ts';
import type { ParsedSvg } from './ParsedSvg.ts';
import type { SvgParserPort } from './SvgParserPort.ts';

/**
 * Per-element reader schema: the geometry attributes (in creation order) that
 * `ShapeFactory.create` expects for each built-in SVG element.
 *
 * This is declarative configuration of the file format, not domain type
 * dispatch: the shape classes themselves stay polymorphic and the factory
 * remains the only type-name dispatch point. Everything not listed here is an
 * unknown element and is rejected, so no data is silently dropped.
 */
const GEOMETRY_ATTRIBUTES: ReadonlyMap<string, readonly string[]> = new Map([
  ['rect', ['x', 'y', 'width', 'height']],
  ['circle', ['cx', 'cy', 'r']],
  ['ellipse', ['cx', 'cy', 'rx', 'ry']],
  ['line', ['x1', 'y1', 'x2', 'y2']],
  ['text', ['x', 'y']],
  ['g', []],
]);

/** SVG descriptive elements that carry no drawable data and are ignored. */
const IGNORED_ELEMENTS: ReadonlySet<string> = new Set(['title', 'desc', 'metadata']);

/** Presentation attributes accepted on every shape, set via `Shape.setAttribute`. */
const PRESENTATION_ATTRIBUTES: readonly string[] = ['fill', 'stroke', 'stroke-width'];

const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 600;

/** Mutable state threaded through one recursive read. */
interface ReadContext {
  /** Ids appearing explicitly in the file (pre-scanned, skipped when auto-assigning). */
  readonly explicitIds: ReadonlySet<string>;
  /** Ids already handed out during this read (explicit ones included). */
  readonly assignedIds: Set<string>;
  /** Next sequence number per tag name for auto-assigned ids. */
  readonly counters: Map<string, number>;
  /** Non-fatal messages, in document order; the editor prefixes them with `warning: `. */
  readonly warnings: string[];
}

/**
 * Reads an SVG document into the domain model (`SvgParserPort` adapter).
 *
 * Namespace-insensitive: only the local part of element/attribute names is
 * considered, so `<svg:svg>` / `<svg:rect>` work. The reader is strict — the
 * contract forbids silently dropping unsupported content — and never returns a
 * half-built document: any error throws and the partially built `Document` is
 * discarded by the caller.
 */
export class SvgParser implements SvgParserPort {
  readonly #shapeFactory: ShapeFactory;

  constructor(shapeFactory: ShapeFactory) {
    this.#shapeFactory = shapeFactory;
  }

  parse(xml: string, sourcePath: string): ParsedSvg {
    const root = new XmlParser().parse(xml);
    const rootTag = SvgParser.localName(root.name);
    if (rootTag !== 'svg') {
      throw new CommandError(`invalid svg: root element is ${rootTag}, expected <svg>`);
    }

    const { width, height } = SvgParser.canvasSize(root);
    const document = new Document(width, height);
    document.setSourcePath(sourcePath);

    const context: ReadContext = {
      explicitIds: SvgParser.collectExplicitIds(root),
      assignedIds: new Set<string>(),
      counters: new Map<string, number>(),
      warnings: [],
    };
    for (const child of root.children) {
      this.#buildShape(child, document.root, document, context);
    }
    return { document, warnings: context.warnings };
  }

  /** Strips the namespace prefix: `svg:rect` -> `rect`. */
  private static localName(name: string): string {
    const colon = name.indexOf(':');
    return colon < 0 ? name : name.slice(colon + 1);
  }

  /** Canvas size: width/height, else the viewBox extent, else the 800x600 default. */
  private static canvasSize(root: XmlElement): { width: number; height: number } {
    const viewBoxSize = SvgParser.viewBoxSize(root);
    const widthAttribute = root.getAttribute('width');
    const heightAttribute = root.getAttribute('height');
    const width =
      widthAttribute === undefined
        ? (viewBoxSize?.width ?? DEFAULT_WIDTH)
        : SvgParser.parseNumber(widthAttribute, 'svg');
    const height =
      heightAttribute === undefined
        ? (viewBoxSize?.height ?? DEFAULT_HEIGHT)
        : SvgParser.parseNumber(heightAttribute, 'svg');
    return { width, height };
  }

  private static viewBoxSize(root: XmlElement): { width: number; height: number } | null {
    const raw = root.getAttribute('viewBox');
    if (raw === undefined) {
      return null;
    }
    const tokens = raw.split(/[\s,]+/).filter((token) => token.length > 0);
    if (tokens.length !== 4) {
      throw new CommandError(`invalid svg: invalid viewBox "${raw}" on svg`);
    }
    SvgParser.parseNumber(tokens[0] ?? '', 'svg');
    SvgParser.parseNumber(tokens[1] ?? '', 'svg');
    return {
      width: SvgParser.parseNumber(tokens[2] ?? '', 'svg'),
      height: SvgParser.parseNumber(tokens[3] ?? '', 'svg'),
    };
  }

  private static parseNumber(raw: string, tag: string): number {
    try {
      return NumberFormat.parse(raw);
    } catch {
      throw new CommandError(`invalid svg: invalid number "${raw}" on ${tag}`);
    }
  }

  /** Pre-scans every explicit id so auto-assigned ids never collide with one. */
  private static collectExplicitIds(root: XmlElement): ReadonlySet<string> {
    const ids = new Set<string>();
    const visit = (element: XmlElement): void => {
      for (const child of element.children) {
        const id = child.getAttribute('id');
        if (id !== undefined && id.length > 0) {
          if (ids.has(id)) {
            throw new CommandError(`id already exists: ${id}`);
          }
          ids.add(id);
        }
        visit(child);
      }
    };
    visit(root);
    return ids;
  }

  private static nextAutoId(tag: string, context: ReadContext): string {
    let counter = context.counters.get(tag) ?? 1;
    for (;;) {
      const candidate = `${tag}${counter}`;
      counter += 1;
      if (!context.explicitIds.has(candidate) && !context.assignedIds.has(candidate)) {
        context.counters.set(tag, counter);
        return candidate;
      }
    }
  }

  #buildShape(
    element: XmlElement,
    parent: Container,
    document: Document,
    context: ReadContext,
  ): void {
    const tag = SvgParser.localName(element.name);
    if (IGNORED_ELEMENTS.has(tag)) {
      return;
    }
    const geometryAttributes = GEOMETRY_ATTRIBUTES.get(tag);
    if (geometryAttributes === undefined) {
      throw new CommandError(`unknown shape type: ${tag} (is the plugin loaded?)`);
    }

    const id = SvgParser.shapeId(tag, element, context);
    const args = SvgParser.shapeArguments(tag, geometryAttributes, element);
    const shape = this.#createShape(tag, id, args);
    SvgParser.applyPresentation(shape, tag, element);

    if (tag === 'g') {
      document.attach(shape, parent);
      const group = shape as Container;
      for (const child of element.children) {
        this.#buildShape(child, group, document, context);
      }
      return;
    }

    // Leaf: `<title>`/`<desc>` children are legal SVG metadata; anything else
    // would be silently lost, so reject it.
    for (const child of element.children) {
      const childTag = SvgParser.localName(child.name);
      if (!IGNORED_ELEMENTS.has(childTag)) {
        throw new CommandError(`unknown shape type: ${childTag} (is the plugin loaded?)`);
      }
    }
    document.attach(shape, parent);
  }

  #createShape(tag: string, id: string, args: readonly string[]): Shape {
    return this.#shapeFactory.create(tag, id, args).shape;
  }

  private static shapeId(tag: string, element: XmlElement, context: ReadContext): string {
    const explicit = element.getAttribute('id');
    if (explicit !== undefined && explicit.length > 0) {
      if (context.assignedIds.has(explicit)) {
        throw new CommandError(`id already exists: ${explicit}`);
      }
      context.assignedIds.add(explicit);
      return explicit;
    }
    const generated = SvgParser.nextAutoId(tag, context);
    context.assignedIds.add(generated);
    context.warnings.push(`assigned id ${generated} to unnamed <${tag}>`);
    return generated;
  }

  private static shapeArguments(
    tag: string,
    geometryAttributes: readonly string[],
    element: XmlElement,
  ): string[] {
    const args: string[] = [];
    for (const attribute of geometryAttributes) {
      const raw = element.getAttribute(attribute);
      if (raw === undefined) {
        throw new CommandError(`invalid svg: missing attribute "${attribute}" on ${tag}`);
      }
      SvgParser.parseNumber(raw, tag);
      args.push(raw);
    }
    if (tag === 'text') {
      // SVG's default `xml:space` handling trims leading/trailing whitespace
      // around text content. Internal whitespace is preserved verbatim, and a
      // whitespace-only payload becomes the empty string. This keeps inline
      // CLI-produced text byte-identical while pretty-printed multi-line
      // `<text>` elements read back without their formatting indentation.
      args.push(element.text.trim());
    }
    return args;
  }

  private static applyPresentation(
    shape: Shape,
    tag: string,
    element: XmlElement,
  ): void {
    for (const attribute of PRESENTATION_ATTRIBUTES) {
      const raw = element.getAttribute(attribute);
      if (raw === undefined) {
        continue;
      }
      if (attribute === 'stroke-width') {
        SvgParser.parseNumber(raw, tag);
      }
      try {
        shape.setAttribute(attribute, raw);
      } catch (error) {
        if (error instanceof CommandError) {
          throw new CommandError(`invalid svg: ${error.message}`);
        }
        throw error;
      }
    }
  }
}
