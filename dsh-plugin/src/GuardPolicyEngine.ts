import type { DshGuardDecision, DshToolInvocation, GuardCheckpointConfig } from './CordisTypes.ts';

export interface AuditRecord {
  readonly timestamp: string;
  readonly tool: string;
  readonly decision: 'allow' | 'deny' | 'confirm';
  readonly ruleId: string;
  readonly detail: string;
}

const DEFAULT_BLOCKED_COMMANDS: readonly string[] = [
  '\\brm\\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\\s+(/|~|\\*)',
  '\\bgit\\s+push\\s+[^\\n]*(--force|-f)\\b',
  '\\bgit\\s+reset\\s+--hard\\b',
  '\\bcurl\\b[^|\\n]*\\|\\s*(sh|bash)\\b',
];

const DEFAULT_CONFIRM_COMMANDS: readonly string[] = [
  '\\brm\\s+-r',
  '\\bchmod\\s+-R\\b',
];

const DEFAULT_PROTECTED_PATHS: readonly string[] = [
  '(^|/)\\.env(\\.|$)',
  '\\.(pem|key|p12)$',
  '(^|/)\\.git/config$',
];

const FILE_MUTATION_TOOLS: ReadonlySet<string> = new Set([
  'write_file',
  'edit_file',
  'delete_file',
  'patch_file',
]);

const SHELL_TOOLS: ReadonlySet<string> = new Set(['bash', 'shell', 'run_command', 'exec']);

/**
 * Rule-based pre-execution guard evaluating agent tool invocations against
 * dangerous shell patterns and protected sensitive file paths.
 */
export class GuardPolicyEngine {
  readonly #blockedCommands: readonly RegExp[];
  readonly #confirmCommands: readonly RegExp[];
  readonly #protectedPaths: readonly RegExp[];
  readonly #auditLog: AuditRecord[] = [];

  constructor(config: GuardCheckpointConfig = {}) {
    this.#blockedCommands = (config.blockedCommandPatterns ?? DEFAULT_BLOCKED_COMMANDS).map(
      (pattern) => new RegExp(pattern, 'i'),
    );
    this.#confirmCommands = (config.confirmCommandPatterns ?? DEFAULT_CONFIRM_COMMANDS).map(
      (pattern) => new RegExp(pattern, 'i'),
    );
    this.#protectedPaths = (config.protectedPathPatterns ?? DEFAULT_PROTECTED_PATHS).map(
      (pattern) => new RegExp(pattern, 'i'),
    );
  }

  get auditLog(): readonly AuditRecord[] {
    return this.#auditLog;
  }

  evaluate(invocation: DshToolInvocation): DshGuardDecision {
    if (SHELL_TOOLS.has(invocation.name)) {
      const command = GuardPolicyEngine.#extractCommandText(invocation.args);
      for (let i = 0; i < this.#blockedCommands.length; i += 1) {
        const regex = this.#blockedCommands[i] as RegExp;
        if (regex.test(command)) {
          const reason = `Blocked destructive command matching rule blocked-cmd-${i + 1}: "${command}"`;
          this.#record(invocation.name, 'deny', `blocked-cmd-${i + 1}`, reason);
          return { kind: 'deny', reason };
        }
      }
      for (let i = 0; i < this.#confirmCommands.length; i += 1) {
        const regex = this.#confirmCommands[i] as RegExp;
        if (regex.test(command)) {
          const reason = `Confirmation required for potentially risky command: "${command}"`;
          this.#record(invocation.name, 'confirm', `confirm-cmd-${i + 1}`, reason);
          return { kind: 'confirm', reason };
        }
      }
    }

    if (FILE_MUTATION_TOOLS.has(invocation.name)) {
      const filePath = GuardPolicyEngine.#extractPath(invocation.args);
      for (let i = 0; i < this.#protectedPaths.length; i += 1) {
        const regex = this.#protectedPaths[i] as RegExp;
        if (filePath.length > 0 && regex.test(filePath)) {
          const reason = `Blocked write to protected sensitive path: "${filePath}"`;
          this.#record(invocation.name, 'deny', `protected-path-${i + 1}`, reason);
          return { kind: 'deny', reason };
        }
      }
    }

    this.#record(invocation.name, 'allow', 'default-allow', 'passed policy checks');
    return { kind: 'allow' };
  }

  #record(
    tool: string,
    decision: 'allow' | 'deny' | 'confirm',
    ruleId: string,
    detail: string,
  ): void {
    this.#auditLog.push({
      timestamp: new Date().toISOString(),
      tool,
      decision,
      ruleId,
      detail,
    });
  }

  static #extractCommandText(args: Readonly<Record<string, unknown>>): string {
    for (const key of ['command', 'cmd', 'CommandLine', 'script']) {
      const value = args[key];
      if (typeof value === 'string') {
        return value;
      }
    }
    return '';
  }

  static #extractPath(args: Readonly<Record<string, unknown>>): string {
    for (const key of ['path', 'filePath', 'Path', 'target']) {
      const value = args[key];
      if (typeof value === 'string') {
        return value;
      }
    }
    return '';
  }
}
