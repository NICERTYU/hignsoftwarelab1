/** The four extension categories tracked in `package.json`'s `contributes`. */
export type PluginCategory = 'shapes' | 'commands' | 'decorators' | 'attributes';

/** Declared extension names inside a plugin's `package.json`. */
export interface PluginContributes {
  readonly shapes?: readonly string[];
  readonly commands?: readonly string[];
  readonly decorators?: readonly string[];
  readonly attributes?: readonly string[];
}

/** Plugin metadata consumed by the unified registration & verification pipeline. */
export interface PluginManifest {
  readonly name: string;
  readonly contributes?: PluginContributes;
}
