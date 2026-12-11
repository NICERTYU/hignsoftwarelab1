/**
 * Structural TypeScript interfaces compatible with DeepSeek Harness (`dsh`)
 * and its Cordis microkernel (`@deepseek-ai/cordis` + `@deepseek-ai/dsh-tools`).
 *
 * Kept dependency-free so the plugin can be type-checked and unit-tested
 * locally without pulling preview packages while remaining drop-in compatible
 * with a live DSH runtime context.
 */

export interface DshToolOutputBlock {
  readonly type: 'text';
  readonly text: string;
}

export interface DshToolDefinition<TArgs = Record<string, unknown>> {
  readonly name: string;
  readonly description: string;
  readonly parameters: Readonly<Record<string, unknown>>;
  execute(args: TArgs): Promise<DshToolOutputBlock | { readonly content: string }>;
}

export interface DshToolInvocation {
  readonly name: string;
  readonly args: Readonly<Record<string, unknown>>;
}

export type DshGuardDecision =
  | { readonly kind: 'allow' }
  | { readonly kind: 'deny'; readonly reason: string }
  | { readonly kind: 'confirm'; readonly reason: string };

export type DshToolGuard = (
  invocation: DshToolInvocation,
) => Promise<DshGuardDecision | void> | DshGuardDecision | void;

export interface DshToolsService {
  register(tool: DshToolDefinition): () => void;
  guard(middleware: DshToolGuard): () => void;
}

export interface DshContext {
  readonly tools: DshToolsService;
  on(event: string, listener: (payload: DshToolInvocation) => void | Promise<void>): () => void;
  effect(callback: () => (() => void) | void): () => void;
}

export interface GuardCheckpointConfig {
  readonly workspaceRoot?: string;
  readonly maxCheckpoints?: number;
  readonly autoCheckpointTools?: readonly string[];
  readonly blockedCommandPatterns?: readonly string[];
  readonly confirmCommandPatterns?: readonly string[];
  readonly protectedPathPatterns?: readonly string[];
}
