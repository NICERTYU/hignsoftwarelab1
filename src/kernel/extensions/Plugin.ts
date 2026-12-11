import type { PluginContext } from './PluginContext.ts';

/**
 * Contract implemented by every plugin module's default export.
 *
 * Plugins are implemented as a class or class instance whose `activate` method
 * registers one or more extensions onto the provided `PluginContext`.
 */
export interface Plugin {
  readonly name?: string;
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void;
}
