/**
 * Raised when a plugin registers an extension object that violates an extension
 * point's structural contract (missing name, non-callable hook, invalid values).
 */
export class PluginContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PluginContractError';
  }
}
