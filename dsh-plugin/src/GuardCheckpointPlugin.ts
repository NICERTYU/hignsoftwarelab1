import { CheckpointStore } from './CheckpointStore.ts';
import type {
  DshContext,
  DshToolInvocation,
  GuardCheckpointConfig,
} from './CordisTypes.ts';
import { GuardPolicyEngine } from './GuardPolicyEngine.ts';

const DEFAULT_AUTO_CHECKPOINT_TOOLS: readonly string[] = [
  'write_file',
  'edit_file',
  'delete_file',
  'patch_file',
];

/**
 * DeepSeek Harness (Cordis) plugin controller wiring:
 * 1. `ctx.tools.guard(...)` safety policy interceptor;
 * 2. `ctx.on('tools/pre-execute', ...)` automatic file checkpointing;
 * 3. `checkpoint_create` / `checkpoint_list` / `checkpoint_diff` / `checkpoint_rollback` tools;
 * all wrapped in `ctx.effect(...)` so unloading the plugin unwinds every registration cleanly.
 */
export class GuardCheckpointPlugin {
  static readonly PLUGIN_NAME = 'dsh-guard-checkpoint';
  static readonly INJECT: readonly string[] = ['tools'];

  readonly policy: GuardPolicyEngine;
  readonly checkpoints: CheckpointStore;
  readonly #autoCheckpointTools: ReadonlySet<string>;

  constructor(config: GuardCheckpointConfig = {}) {
    this.policy = new GuardPolicyEngine(config);
    this.checkpoints = new CheckpointStore(
      config.workspaceRoot ?? process.cwd(),
      config.maxCheckpoints ?? 30,
    );
    this.#autoCheckpointTools = new Set(
      config.autoCheckpointTools ?? DEFAULT_AUTO_CHECKPOINT_TOOLS,
    );
  }

  apply(ctx: DshContext): void {
    ctx.effect(() => {
      const disposers: Array<() => void> = [];

      disposers.push(ctx.tools.guard((invocation) => this.policy.evaluate(invocation)));

      disposers.push(
        ctx.on('tools/pre-execute', (invocation) => {
          this.#autoCapture(invocation);
        }),
      );

      disposers.push(
        ctx.tools.register({
          name: 'checkpoint_create',
          description: 'Create a named file checkpoint snapshot before risky edits.',
          parameters: {
            type: 'object',
            properties: {
              label: { type: 'string', description: 'Short human-readable checkpoint label' },
              paths: {
                type: 'array',
                items: { type: 'string' },
                description: 'Workspace-relative file paths to snapshot',
              },
            },
            required: ['label', 'paths'],
          },
          execute: async (args) => {
            const label = String(args.label ?? 'manual');
            const paths = Array.isArray(args.paths) ? args.paths.map(String) : [];
            const cp = this.checkpoints.createCheckpoint(label, 'checkpoint_create', paths);
            return {
              content: `Created checkpoint ${cp.id} ("${cp.label}") tracking ${cp.snapshots.length} file(s).`,
            };
          },
        }),
      );

      disposers.push(
        ctx.tools.register({
          name: 'checkpoint_list',
          description: 'List available file checkpoints and guard policy audit statistics.',
          parameters: { type: 'object', properties: {} },
          execute: async () => {
            const list = this.checkpoints.listCheckpoints();
            const denied = this.policy.auditLog.filter((r) => r.decision === 'deny').length;
            const lines =
              list.length === 0
                ? ['(no checkpoints recorded)']
                : list.map(
                    (cp) =>
                      `${cp.id}  [${cp.triggerTool}]  ${cp.label}  (${cp.snapshots.length} file(s))`,
                  );
            lines.push(
              `Guard audit: ${this.policy.auditLog.length} checks (${denied} blocked).`,
            );
            return { content: lines.join('\n') };
          },
        }),
      );

      disposers.push(
        ctx.tools.register({
          name: 'checkpoint_diff',
          description: 'Show which tracked files changed since a recorded checkpoint.',
          parameters: {
            type: 'object',
            properties: {
              checkpointId: { type: 'string', description: 'Checkpoint ID, e.g. cp-001' },
            },
            required: ['checkpointId'],
          },
          execute: async (args) => {
            const id = String(args.checkpointId ?? '');
            const diffs = this.checkpoints.diffCheckpoint(id);
            const lines = diffs.map((d) => `[${d.status.toUpperCase()}] ${d.path}`);
            return { content: lines.length === 0 ? '(no tracked files)' : lines.join('\n') };
          },
        }),
      );

      disposers.push(
        ctx.tools.register({
          name: 'checkpoint_rollback',
          description: 'Roll workspace files back to the exact state captured in a checkpoint.',
          parameters: {
            type: 'object',
            properties: {
              checkpointId: { type: 'string', description: 'Checkpoint ID to restore' },
            },
            required: ['checkpointId'],
          },
          execute: async (args) => {
            const id = String(args.checkpointId ?? '');
            const summary = this.checkpoints.rollbackCheckpoint(id);
            return {
              content: `Rolled back to ${summary.checkpointId}: restored ${summary.restoredFiles.length} file(s), removed ${summary.removedFiles.length} newly created file(s).`,
            };
          },
        }),
      );

      return () => {
        for (const dispose of disposers.reverse()) {
          dispose();
        }
      };
    });
  }

  #autoCapture(invocation: DshToolInvocation): void {
    if (!this.#autoCheckpointTools.has(invocation.name)) {
      return;
    }
    const targetPath = GuardCheckpointPlugin.#extractTargetPath(invocation.args);
    if (targetPath === null) {
      return;
    }
    try {
      this.checkpoints.createCheckpoint(
        `before ${invocation.name} ${targetPath}`,
        invocation.name,
        [targetPath],
      );
    } catch {
      // Ignore paths outside workspaceRoot so auto-checkpointing never crashes non-workspace calls.
    }
  }

  static #extractTargetPath(args: Readonly<Record<string, unknown>>): string | null {
    for (const key of ['path', 'filePath', 'Path', 'target']) {
      const value = args[key];
      if (typeof value === 'string' && value.trim().length > 0) {
        return value;
      }
    }
    return null;
  }
}
