import type { Plugin } from '../../../src/kernel/extensions/Plugin.ts';
import type { PluginContext } from '../../../src/kernel/extensions/PluginContext.ts';
import type { PluginManifest } from '../../../src/kernel/extensions/PluginManifest.ts';
import { DirCommand } from './DirCommand.ts';
import type { DirectoryReader } from './DirectoryReader.ts';
import { NodeFsDirectoryAdapter } from './NodeFsDirectoryAdapter.ts';

/**
 * Plugin registering the `dir` command via the `Command` extension point.
 *
 * Defaults to `NodeFsDirectoryAdapter`; accepts an optional `DirectoryReader`
 * via constructor or `options.directoryReader` for testing or custom environments.
 */
export class DirCommandPlugin implements Plugin {
  static readonly MANIFEST: PluginManifest = {
    name: '@svgframe/plugin-command-dir',
    contributes: {
      commands: ['dir'],
    },
  };

  readonly name = DirCommandPlugin.MANIFEST.name;
  readonly #defaultReader: DirectoryReader | undefined;

  constructor(reader?: DirectoryReader) {
    this.#defaultReader = reader;
  }

  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void {
    const reader = DirCommandPlugin.#resolveReader(options, this.#defaultReader);
    context.registerCommand(new DirCommand(reader));
  }

  static #resolveReader(
    options: Readonly<Record<string, unknown>> | undefined,
    fallback: DirectoryReader | undefined,
  ): DirectoryReader {
    const injected = options?.directoryReader;
    if (DirCommandPlugin.#isDirectoryReader(injected)) {
      return injected;
    }
    if (fallback !== undefined) {
      return fallback;
    }
    const cwdOption = options?.cwd;
    if (typeof cwdOption === 'string' && cwdOption.length > 0) {
      return new NodeFsDirectoryAdapter(() => cwdOption);
    }
    return new NodeFsDirectoryAdapter();
  }

  static #isDirectoryReader(value: unknown): value is DirectoryReader {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as { getWorkingDirectory?: unknown; listEntries?: unknown };
    return (
      typeof candidate.getWorkingDirectory === 'function' &&
      typeof candidate.listEntries === 'function'
    );
  }
}
