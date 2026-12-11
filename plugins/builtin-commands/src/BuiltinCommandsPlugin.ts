import { NumberFormat } from '../../../src/kernel/domain/NumberFormat.ts';
import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { BuiltinCommand } from './BuiltinCommand.ts';

const UNBOUNDED = Number.POSITIVE_INFINITY;

/** Registers all 19 Phase 1 built-in CLI commands via the `Command` extension point. */
export class BuiltinCommandsPlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/builtin-commands',
    contributes: {
      commands: [
        'init',
        'read',
        'save',
        'canvas',
        'create',
        'delete',
        'move',
        'scale',
        'set',
        'group',
        'ungroup',
        'addto',
        'front',
        'back',
        'tree',
        'show',
        'help',
        'undo',
        'redo',
      ],
    },
  };

  readonly name = BuiltinCommandsPlugin.MANIFEST.name;

  activate(context: PluginContext): void {
    const commands: BuiltinCommand[] = [
      // --- Document -------------------------------------------------------
      new BuiltinCommand({
        name: 'init',
        syntax: 'init [w] [h]',
        description: 'new empty canvas (default 800x600)',
        section: 'Document',
        requiresDocument: false,
        minArgs: 0,
        maxArgs: 2,
        run: (args, ctx) => {
          const width = args.length >= 1 ? NumberFormat.parse(args[0] as string) : undefined;
          const height = args.length >= 2 ? NumberFormat.parse(args[1] as string) : undefined;
          return ctx.editor.init(width, height);
        },
      }),
      new BuiltinCommand({
        name: 'read',
        syntax: 'read <file.svg>',
        description: 'load an SVG file as the current document',
        section: 'Document',
        requiresDocument: false,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.editor.read(args[0] as string),
      }),
      new BuiltinCommand({
        name: 'save',
        syntax: 'save [file.svg]',
        description: 'save the document (default: its source path)',
        section: 'Document',
        requiresDocument: true,
        minArgs: 0,
        maxArgs: 1,
        run: (args, ctx) => (args.length === 0 ? ctx.editor.save() : ctx.editor.save(args[0])),
      }),
      new BuiltinCommand({
        name: 'canvas',
        syntax: 'canvas [w] [h]',
        description: 'show the canvas size, or resize it',
        section: 'Document',
        requiresDocument: true,
        minArgs: 0,
        maxArgs: 2,
        run: (args, ctx) => {
          if (args.length === 0) {
            return ctx.editor.canvas();
          }
          const width = NumberFormat.parse(args[0] as string);
          const height = args.length === 2 ? NumberFormat.parse(args[1] as string) : undefined;
          return ctx.editor.canvas(width, height);
        },
      }),

      // --- Shapes ---------------------------------------------------------
      new BuiltinCommand({
        name: 'create',
        syntax: 'create <type> <id> [params…] [in <containerId>]',
        description: 'create a rect/circle/ellipse/line/text/g shape',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 2,
        maxArgs: UNBOUNDED,
        run: (args, ctx) =>
          ctx.editor.createShape(args[0] as string, args[1] as string, args.slice(2)),
      }),
      new BuiltinCommand({
        name: 'delete',
        syntax: 'delete <id>',
        description: 'delete a shape (a container with all descendants)',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.editor.deleteShape(args[0] as string),
      }),
      new BuiltinCommand({
        name: 'move',
        syntax: 'move <id> <dx> <dy>',
        description: 'translate a shape by a delta',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 3,
        maxArgs: 3,
        run: (args, ctx) =>
          ctx.editor.moveShape(
            args[0] as string,
            NumberFormat.parse(args[1] as string),
            NumberFormat.parse(args[2] as string),
          ),
      }),
      new BuiltinCommand({
        name: 'scale',
        syntax: 'scale <id> <factor>',
        description: 'scale all geometry by a positive factor',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 2,
        maxArgs: 2,
        run: (args, ctx) =>
          ctx.editor.scaleShape(args[0] as string, NumberFormat.parse(args[1] as string)),
      }),
      new BuiltinCommand({
        name: 'set',
        syntax: 'set <id> <attr> <value>',
        description: 'set fill/stroke/stroke-width, a geometry attribute or text',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 3,
        maxArgs: 3,
        run: (args, ctx) =>
          ctx.editor.setAttribute(args[0] as string, args[1] as string, args[2] as string),
      }),
      new BuiltinCommand({
        name: 'group',
        syntax: 'group <newId> <id1> <id2>…',
        description: 'collect existing shapes into a new container',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 2,
        maxArgs: UNBOUNDED,
        run: (args, ctx) => ctx.editor.groupShapes(args[0] as string, args.slice(1)),
      }),
      new BuiltinCommand({
        name: 'ungroup',
        syntax: 'ungroup <gid>',
        description: 'dissolve a container, promoting its children',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.editor.ungroupShape(args[0] as string),
      }),
      new BuiltinCommand({
        name: 'addto',
        syntax: 'addto <gid> <id>',
        description: 'move an existing shape into a container',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 2,
        maxArgs: 2,
        run: (args, ctx) => ctx.editor.addToGroup(args[0] as string, args[1] as string),
      }),
      new BuiltinCommand({
        name: 'front',
        syntax: 'front <id>',
        description: 'move a shape to the front of its siblings',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.editor.bringToFront(args[0] as string),
      }),
      new BuiltinCommand({
        name: 'back',
        syntax: 'back <id>',
        description: 'move a shape to the back of its siblings',
        section: 'Shapes',
        requiresDocument: true,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.editor.sendToBack(args[0] as string),
      }),

      // --- Display --------------------------------------------------------
      new BuiltinCommand({
        name: 'tree',
        syntax: 'tree [id]',
        description: 'show the document tree, or the subtree at id',
        section: 'Display',
        requiresDocument: true,
        minArgs: 0,
        maxArgs: 1,
        run: (args, ctx) => ctx.formatTree(args[0]),
      }),
      new BuiltinCommand({
        name: 'show',
        syntax: 'show <id>',
        description: "show one shape's attribute details",
        section: 'Display',
        requiresDocument: true,
        minArgs: 1,
        maxArgs: 1,
        run: (args, ctx) => ctx.formatShow(args[0] as string),
      }),
      new BuiltinCommand({
        name: 'help',
        syntax: 'help',
        description: 'show this command list',
        section: 'Display',
        requiresDocument: false,
        minArgs: 0,
        maxArgs: 0,
        run: (_args, ctx) => ctx.formatHelp(),
      }),

      // --- History --------------------------------------------------------
      new BuiltinCommand({
        name: 'undo',
        syntax: 'undo',
        description: 'undo the last edit command',
        section: 'History',
        requiresDocument: true,
        minArgs: 0,
        maxArgs: 0,
        run: (_args, ctx) => ctx.editor.undo(),
      }),
      new BuiltinCommand({
        name: 'redo',
        syntax: 'redo',
        description: 'redo the last undone edit command',
        section: 'History',
        requiresDocument: true,
        minArgs: 0,
        maxArgs: 0,
        run: (_args, ctx) => ctx.editor.redo(),
      }),
    ];

    for (const command of commands) {
      context.registerCommand(command);
    }
  }
}
