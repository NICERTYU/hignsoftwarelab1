import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Plugin } from '../kernel/extensions/Plugin.ts';
import type {
  PluginCategory,
  PluginContributes,
  PluginManifest,
} from '../kernel/extensions/PluginManifest.ts';
import type { PluginRegistrar } from './PluginRegistrar.ts';

interface PluginConfigEntry {
  readonly module: string;
  readonly enabled?: boolean;
  readonly options?: Readonly<Record<string, unknown>>;
}

interface ParsedPluginConfig {
  readonly plugins: readonly PluginConfigEntry[];
}

interface ResolvedPluginTarget {
  readonly entryPath: string;
  readonly manifest: PluginManifest;
}

type PluginConstructor = new () => Plugin;

const MANIFEST_CATEGORIES: readonly PluginCategory[] = [
  'shapes',
  'commands',
  'decorators',
  'attributes',
];

/**
 * Config-driven dynamic plugin loader (Assembly Mode B).
 *
 * Strictly generic: resolves module specifiers from `plugins.config.json` via
 * filesystem paths (relative to the config file directory) or standard Node
 * package resolution, reads each package's `package.json` `contributes`
 * manifest, imports the module dynamically, and delegates registration/rollback
 * to `PluginRegistrar`. Contains zero hardcoded plugin imports, name tables, or
 * plugin-specific branches.
 */
export class PluginLoader {
  readonly #registrar: PluginRegistrar;

  constructor(registrar: PluginRegistrar) {
    this.#registrar = registrar;
  }

  /** Loads and activates every enabled plugin declared in `configPath`. */
  async loadFromConfig(configPath: string): Promise<void> {
    const resolvedConfigPath = resolve(configPath);
    const config = PluginLoader.#readAndValidateConfig(resolvedConfigPath);
    if (config === null) {
      this.#registrar.reportError('error: invalid plugin config');
      return;
    }

    const configDir = dirname(resolvedConfigPath);
    for (const entry of config.plugins) {
      if (entry.enabled === false) {
        continue;
      }
      await this.#loadSinglePlugin(entry, configDir);
    }
  }

  async #loadSinglePlugin(entry: PluginConfigEntry, configDir: string): Promise<void> {
    const resolved = PluginLoader.#resolvePluginTarget(entry.module, configDir);
    if (resolved === null) {
      this.#registrar.reportError(`error: plugin not found: ${entry.module}`);
      return;
    }

    let imported: Record<string, unknown>;
    try {
      const moduleUrl = pathToFileURL(resolved.entryPath).href;
      imported = (await import(moduleUrl)) as Record<string, unknown>;
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.#registrar.reportError(
        `error: plugin failed to activate: ${resolved.manifest.name} (${reason})`,
      );
      return;
    }

    if (!('default' in imported) || imported.default === undefined || imported.default === null) {
      this.#registrar.reportError(`error: plugin has no default export: ${entry.module}`);
      return;
    }

    const plugin = PluginLoader.#instantiatePlugin(imported.default);
    if (plugin === null) {
      this.#registrar.reportError(
        `error: plugin failed to activate: ${resolved.manifest.name} (default export must implement activate(context, options))`,
      );
      return;
    }

    this.#registrar.registerPlugin(plugin, resolved.manifest, entry.options);
  }

  static #instantiatePlugin(candidate: unknown): Plugin | null {
    if (typeof candidate === 'object' && candidate !== null) {
      const record = candidate as { activate?: unknown };
      if (typeof record.activate === 'function') {
        return candidate as Plugin;
      }
      return null;
    }
    if (typeof candidate === 'function') {
      const proto = (candidate as { prototype?: { activate?: unknown } }).prototype;
      if (proto !== undefined && typeof proto.activate === 'function') {
        const Ctor = candidate as PluginConstructor;
        return new Ctor();
      }
    }
    return null;
  }

  static #readAndValidateConfig(configPath: string): ParsedPluginConfig | null {
    let rawText: string;
    try {
      rawText = readFileSync(configPath, 'utf8');
    } catch {
      return null;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return null;
    }

    if (!PluginLoader.#isPlainObject(parsed) || !Array.isArray(parsed.plugins)) {
      return null;
    }

    const entries: PluginConfigEntry[] = [];
    for (const item of parsed.plugins) {
      if (!PluginLoader.#isPlainObject(item)) {
        return null;
      }
      if (typeof item.module !== 'string' || item.module.trim().length === 0) {
        return null;
      }
      if (item.enabled !== undefined && typeof item.enabled !== 'boolean') {
        return null;
      }
      if (item.options !== undefined && !PluginLoader.#isPlainObject(item.options)) {
        return null;
      }
      entries.push({
        module: item.module,
        enabled: item.enabled,
        options: item.options,
      });
    }
    return { plugins: entries };
  }

  static #resolvePluginTarget(specifier: string, configDir: string): ResolvedPluginTarget | null {
    if (PluginLoader.#isPathSpecifier(specifier)) {
      return PluginLoader.#resolvePathTarget(specifier, configDir);
    }
    return PluginLoader.#resolvePackageTarget(specifier, configDir);
  }

  static #isPathSpecifier(specifier: string): boolean {
    return specifier.startsWith('./') || specifier.startsWith('../') || isAbsolute(specifier);
  }

  static #resolvePathTarget(specifier: string, configDir: string): ResolvedPluginTarget | null {
    const candidate = resolve(configDir, specifier);
    if (existsSync(candidate)) {
      const stats = statSync(candidate);
      if (stats.isDirectory()) {
        const pkgPath = join(candidate, 'package.json');
        if (existsSync(pkgPath)) {
          const pkg = PluginLoader.#readPackageJson(pkgPath);
          if (pkg === null) {
            return null;
          }
          const entryRelative = PluginLoader.#extractEntry(pkg) ?? 'index.js';
          const entryPath = resolve(candidate, entryRelative);
          if (!existsSync(entryPath) || !statSync(entryPath).isFile()) {
            return null;
          }
          return {
            entryPath,
            manifest: PluginLoader.#extractManifest(pkg, specifier),
          };
        }
        const fallbackEntry = PluginLoader.#findFirstExistingFile([
          join(candidate, 'index.ts'),
          join(candidate, 'index.js'),
          join(candidate, 'index.mjs'),
          join(candidate, 'src', 'index.ts'),
          join(candidate, 'src', 'index.js'),
        ]);
        if (fallbackEntry === null) {
          return null;
        }
        return {
          entryPath: fallbackEntry,
          manifest: { name: specifier, contributes: {} },
        };
      }
      if (stats.isFile()) {
        const manifest = PluginLoader.#findSiblingManifest(candidate, specifier);
        return { entryPath: candidate, manifest };
      }
    }

    const withExtension = PluginLoader.#findFirstExistingFile([
      `${candidate}.ts`,
      `${candidate}.js`,
      `${candidate}.mjs`,
    ]);
    if (withExtension === null) {
      return null;
    }
    return {
      entryPath: withExtension,
      manifest: PluginLoader.#findSiblingManifest(withExtension, specifier),
    };
  }

  static #resolvePackageTarget(specifier: string, configDir: string): ResolvedPluginTarget | null {
    const resolver = createRequire(join(configDir, '__plugin_resolver__.cjs'));
    let entryPath: string;
    try {
      entryPath = resolver.resolve(specifier);
    } catch {
      return null;
    }
    if (!existsSync(entryPath) || !statSync(entryPath).isFile()) {
      return null;
    }
    const manifest = PluginLoader.#findPackageManifest(entryPath, specifier);
    return { entryPath, manifest };
  }

  static #findSiblingManifest(entryFile: string, fallbackName: string): PluginManifest {
    const dir = dirname(entryFile);
    const directPkg = join(dir, 'package.json');
    if (existsSync(directPkg)) {
      const pkg = PluginLoader.#readPackageJson(directPkg);
      if (pkg !== null && 'contributes' in pkg) {
        return PluginLoader.#extractManifest(pkg, fallbackName);
      }
    }
    const parentPkg = join(dirname(dir), 'package.json');
    if (existsSync(parentPkg)) {
      const pkg = PluginLoader.#readPackageJson(parentPkg);
      if (pkg !== null && 'contributes' in pkg) {
        return PluginLoader.#extractManifest(pkg, fallbackName);
      }
    }
    return { name: fallbackName, contributes: {} };
  }

  static #findPackageManifest(entryFile: string, specifier: string): PluginManifest {
    let currentDir = dirname(entryFile);
    for (;;) {
      const pkgPath = join(currentDir, 'package.json');
      if (existsSync(pkgPath)) {
        const pkg = PluginLoader.#readPackageJson(pkgPath);
        if (pkg !== null) {
          return PluginLoader.#extractManifest(pkg, specifier);
        }
      }
      const parent = dirname(currentDir);
      if (parent === currentDir) {
        return { name: specifier, contributes: {} };
      }
      currentDir = parent;
    }
  }

  static #readPackageJson(pkgPath: string): Record<string, unknown> | null {
    try {
      const parsed: unknown = JSON.parse(readFileSync(pkgPath, 'utf8'));
      return PluginLoader.#isPlainObject(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  static #extractEntry(pkg: Record<string, unknown>): string | null {
    if (typeof pkg.main === 'string' && pkg.main.trim().length > 0) {
      return pkg.main;
    }
    const exportsField = pkg.exports;
    if (typeof exportsField === 'string' && exportsField.trim().length > 0) {
      return exportsField;
    }
    if (PluginLoader.#isPlainObject(exportsField) && typeof exportsField['.'] === 'string') {
      return exportsField['.'];
    }
    return null;
  }

  static #extractManifest(pkg: Record<string, unknown>, fallbackName: string): PluginManifest {
    const name =
      typeof pkg.name === 'string' && pkg.name.trim().length > 0 ? pkg.name : fallbackName;
    const rawContributes = pkg.contributes;
    if (!PluginLoader.#isPlainObject(rawContributes)) {
      return { name, contributes: {} };
    }
    const contributes: {
      shapes?: string[];
      commands?: string[];
      decorators?: string[];
      attributes?: string[];
    } = {};
    for (const category of MANIFEST_CATEGORIES) {
      const value = rawContributes[category];
      if (Array.isArray(value) && value.every((item) => typeof item === 'string')) {
        contributes[category] = [...value];
      }
    }
    return { name, contributes: contributes as PluginContributes };
  }

  static #findFirstExistingFile(paths: readonly string[]): string | null {
    for (const candidate of paths) {
      if (existsSync(candidate) && statSync(candidate).isFile()) {
        return candidate;
      }
    }
    return null;
  }

  static #isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  }
}
