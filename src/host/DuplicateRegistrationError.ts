import type { PluginCategory } from '../kernel/extensions/PluginManifest.ts';

/** Internal signal thrown during staged activation when an extension name collides. */
export class DuplicateRegistrationError extends Error {
  readonly category: PluginCategory;
  readonly itemName: string;

  constructor(category: PluginCategory, itemName: string) {
    super(`duplicate registration: ${category}/${itemName}`);
    this.name = 'DuplicateRegistrationError';
    this.category = category;
    this.itemName = itemName;
  }
}
