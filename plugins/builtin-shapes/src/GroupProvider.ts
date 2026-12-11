import type {
  ShapeCreateContext,
  ShapeProvider,
  SvgDeserializeContext,
} from '../../../src/kernel/extensions/ShapeProvider.ts';
import type { SvgElementNode } from '../../../src/kernel/extensions/SvgElementNode.ts';
import { Group } from './Group.ts';

/** `ShapeProvider` for plain `<g>` group containers. */
export class GroupProvider implements ShapeProvider {
  readonly typeId = Group.typeId;
  readonly svgTag = 'g';
  readonly minimumArgumentCount = Group.minimumArgumentCount;

  create(id: string, args: readonly string[], _context: ShapeCreateContext): Group {
    return Group.create(id, args);
  }

  deserialize(element: SvgElementNode, id: string, context: SvgDeserializeContext): Group {
    const group = new Group(id);
    context.applyPresentation(group, 'g', element);
    for (const childElement of element.children) {
      const child = context.parseChild(childElement);
      if (child !== null) {
        group.appendChild(child);
      }
    }
    return group;
  }
}
