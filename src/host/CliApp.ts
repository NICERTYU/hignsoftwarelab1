import { CommandDispatcher } from '../kernel/cli/CommandDispatcher.ts';
import { Repl } from '../kernel/cli/Repl.ts';
import type { ReplOptions } from '../kernel/cli/Repl.ts';
import { Editor } from '../kernel/editor/Editor.ts';
import type { FileGateway } from '../kernel/io/FileGateway.ts';
import { FileSystemGateway } from '../kernel/io/FileSystemGateway.ts';
import { SvgParser } from '../kernel/io/SvgParser.ts';
import { SvgWriter } from '../kernel/io/SvgWriter.ts';
import { KernelRegistries } from '../kernel/registry/KernelRegistries.ts';
import { BuiltinAssembly } from './BuiltinAssembly.ts';
import { CodeAssembly } from './CodeAssembly.ts';
import { PluginLoader } from './PluginLoader.ts';
import { PluginRegistrar } from './PluginRegistrar.ts';

/** Parsed CLI startup flags selecting assembly mode. */
export interface CliLaunchOptions {
  /** When set, runs Mode B (`PluginLoader`) against the given config path. */
  readonly configPath?: string;
  /** When true, loads only built-in shapes and commands (Phase 1 compatibility mode). */
  readonly noPlugins?: boolean;
  /** Optional custom FileGateway (e.g. in-memory fake for tests). */
  readonly fileGateway?: FileGateway;
  /** Optional REPL stream overrides. */
  readonly repl?: ReplOptions;
}

/** Built runtime stack returned by `CliApp.createSession`. */
export interface AssembledRuntime {
  readonly registries: KernelRegistries;
  readonly editor: Editor;
  readonly dispatcher: CommandDispatcher;
  readonly repl: Repl;
  readonly startupErrors: readonly string[];
}

/**
 * Host application bootstrapper supporting:
 * - Mode A (default): code assembly via `CodeAssembly`
 * - Mode B (`--config <path>`): config assembly via `PluginLoader`
 * - Baseline (`--no-plugins`): built-in shapes & commands only
 */
export class CliApp {
  static parseArgs(argv: readonly string[]): CliLaunchOptions {
    let configPath: string | undefined;
    let noPlugins = false;
    for (let i = 0; i < argv.length; i += 1) {
      const arg = argv[i] as string;
      if (arg === '--no-plugins') {
        noPlugins = true;
      } else if (arg === '--config') {
        const next = argv[i + 1];
        if (next !== undefined) {
          configPath = next;
          i += 1;
        } else {
          configPath = '';
        }
      } else if (arg.startsWith('--config=')) {
        configPath = arg.slice('--config='.length);
      }
    }
    return { configPath, noPlugins };
  }

  /** Wires kernel registries, loads plugins according to `options`, and builds REPL. */
  async createRuntime(options: CliLaunchOptions = {}): Promise<AssembledRuntime> {
    const registries = new KernelRegistries();
    const output = options.repl?.output ?? process.stdout;
    const registrar = new PluginRegistrar(registries, (errorLine) => {
      output.write(`${errorLine}\n`);
    });

    if (options.noPlugins === true) {
      BuiltinAssembly.registerBuiltins(registrar);
    } else if (options.configPath !== undefined) {
      BuiltinAssembly.registerBuiltins(registrar);
      const loader = new PluginLoader(registrar);
      await loader.loadFromConfig(options.configPath);
    } else {
      CodeAssembly.assemble(registrar);
    }

    const svgParser = new SvgParser(registries.shapeFactory);
    const svgWriter = new SvgWriter();
    const fileGateway = options.fileGateway ?? new FileSystemGateway();
    const editor = new Editor({
      shapeFactory: registries.shapeFactory,
      svgParser,
      svgWriter,
      fileGateway,
      attributeHandlers: registries.attributeHandlers,
      eventBus: registries.eventBus,
    });
    const dispatcher = new CommandDispatcher(
      editor,
      registries.commands,
      registries.treeDecorators,
    );
    const repl = new Repl(dispatcher, options.repl);
    return {
      registries,
      editor,
      dispatcher,
      repl,
      startupErrors: registrar.errors,
    };
  }

  /** Entry point called by `src/main.ts`. */
  async run(argv: readonly string[], replOptions?: ReplOptions): Promise<void> {
    const launchOptions = CliApp.parseArgs(argv);
    const runtime = await this.createRuntime({
      ...launchOptions,
      repl: replOptions,
    });
    await runtime.repl.run();
  }
}
