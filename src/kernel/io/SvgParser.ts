import { CommandError } from '../domain/CommandError.ts';
import { Document } from '../domain/Document.ts';
import { NumberFormat } from '../domain/NumberFormat.ts';
import type { Shape } from '../domain/Shape.ts';
import type { SvgDeserializeContext } from '../extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../extensions/SvgElementNode.ts';
import type { ShapeFactory } from '../registry/ShapeFactory.ts';
import type { ParsedSvg } from './ParsedSvg.ts';
import type { SvgParserPort } from './SvgParserPort.ts';
import { XmlParser } from './XmlParser.ts';

/** SVG descriptive elements carrying no drawable geometry, skipped during read. */
const IGNORED_ELEMENTS: ReadonlySet<string> = new Set(['title', 'desc', 'metadata']);

/** Presentation attributes applied to shapes during read. */
const PRESENTATION_ATTRIBUTES: readonly string[] = ['fill', 'stroke', 'stroke-width'];

const DEFAULT_WIDTH = 800;
const DEFAULT_HEIGHT = 600;

interface ReadState {
  readonly explicitIds: ReadonlySet<string>;
  readonly assignedIds: Set<string>;
  readonly counters: Map<string, number>;
  readonly warnings: string[];
}

/**
 * Plugin-driven SVG reader (`SvgParserPort`).
 *
 * Contains zero hardcoded shape schemas or tag branches: every drawable XML
 * element is dispatched through `ShapeFactory.findForSvg(localTag, dataKind)`
 * to its registered `ShapeProvider.deserialize()`.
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

    const state: ReadState = {
      explicitIds: SvgParser.collectExplicitIds(root),
      assignedIds: new Set<string>(),
      counters: new Map<string, number>(),
      warnings: [],
    };
    const context = this.#createDeserializeContext(state);

    for (const child of root.children) {
      const shape = this.#parseElement(child, state, context);
      if (shape !== null) {
        document.attach(shape, document.root);
      }
    }
    return { document, warnings: state.warnings };
  }

  #createDeserializeContext(state: ReadState): SvgDeserializeContext {
    return {
      parseChild: (element: SvgElementNode) => this.#parseElement(element, state, this.#createDeserializeContext(state)),
      parseNumber: (raw: string, tag: string) => SvgParser.parseNumber(raw, tag),
      requireAttribute: (element: SvgElementNode, attribute: string, tag: string) => {
        const value = element.getAttribute(attribute);
        if (value === undefined) {
          throw new CommandError(`invalid svg: missing attribute "${attribute}" on ${tag}`);
        }
        return value;
      },
      applyPresentation: (shape: Shape, tag: string, element: SvgElementNode) => {
        SvgParser.applyPresentation(shape, tag, element);
      },
      rejectUnexpectedChildren: (element: SvgElementNode) => {
        for (const child of element.children) {
          const childTag = SvgParser.localName(child.name);
          if (!IGNORED_ELEMENTS.has(childTag)) {
            throw new CommandError(`unknown shape type: ${childTag} (is the plugin loaded?)`);
          }
        }
      },
      addWarning: (message: string) => {
        state.warnings.push(message);
      },
      hasShapeType: (type: string) => this.#shapeFactory.hasShapeType(type),
      createShape: (type: string, id: string, args: readonly string[]) =>
        this.#shapeFactory.createShape(type, id, args),
    };
  }

  #parseElement(
    element: SvgElementNode,
    state: ReadState,
    context: SvgDeserializeContext,
  ): Shape | null {
    const tag = SvgParser.localName(element.name);
    if (IGNORED_ELEMENTS.has(tag)) {
      return null;
    }
    const dataKind = element.getAttribute('data-kind');
    const provider = this.#shapeFactory.findForSvg(tag, dataKind);
    if (provider === undefined) {
      throw new CommandError(`unknown shape type: ${tag} (is the plugin loaded?)`);
    }
    const id = SvgParser.shapeId(tag, element, state);
    return provider.deserialize(element, id, context);
  }

  private static localName(name: string): string {
    const colon = name.indexOf(':');
    return colon < 0 ? name : name.slice(colon + 1);
  }

  private static canvasSize(root: SvgElementNode): { width: number; height: number } {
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

  private static viewBoxSize(root: SvgElementNode): { width: number; height: number } | null {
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

  private static collectExplicitIds(root: SvgElementNode): ReadonlySet<string> {
    const ids = new Set<string>();
    const visit = (element: SvgElementNode): void => {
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

  private static nextAutoId(tag: string, state: ReadState): string {
    let counter = state.counters.get(tag) ?? 1;
    for (;;) {
      const candidate = `${tag}${counter}`;
      counter += 1;
      if (!state.explicitIds.has(candidate) && !state.assignedIds.has(candidate)) {
        state.counters.set(tag, counter);
        return candidate;
      }
    }
  }

  private static shapeId(tag: string, element: SvgElementNode, state: ReadState): string {
    const explicit = element.getAttribute('id');
    if (explicit !== undefined && explicit.length > 0) {
      if (state.assignedIds.has(explicit)) {
        throw new CommandError(`id already exists: ${explicit}`);
      }
      state.assignedIds.add(explicit);
      return explicit;
    }
    const generated = SvgParser.nextAutoId(tag, state);
    state.assignedIds.add(generated);
    state.warnings.push(`assigned id ${generated} to unnamed <${tag}>`);
    return generated;
  }

  private static applyPresentation(shape: Shape, tag: string, element: SvgElementNode): void {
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
