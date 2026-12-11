import type { DshContext, GuardCheckpointConfig } from './CordisTypes.ts';
import { GuardCheckpointPlugin } from './GuardCheckpointPlugin.ts';

export const name = GuardCheckpointPlugin.PLUGIN_NAME;
export const inject = GuardCheckpointPlugin.INJECT;

/** Standard Cordis plugin entry point invoked by DeepSeek Harness. */
export function apply(ctx: DshContext, config: GuardCheckpointConfig = {}): GuardCheckpointPlugin {
  const plugin = new GuardCheckpointPlugin(config);
  plugin.apply(ctx);
  return plugin;
}

export { CheckpointStore } from './CheckpointStore.ts';
export type {
  CheckpointDiffEntry,
  CheckpointEntry,
  FileSnapshot,
  RollbackSummary,
} from './CheckpointStore.ts';
export type {
  DshContext,
  DshGuardDecision,
  DshToolDefinition,
  DshToolGuard,
  DshToolInvocation,
  DshToolsService,
  GuardCheckpointConfig,
} from './CordisTypes.ts';
export { GuardCheckpointPlugin } from './GuardCheckpointPlugin.ts';
export { GuardPolicyEngine } from './GuardPolicyEngine.ts';
export type { AuditRecord } from './GuardPolicyEngine.ts';
