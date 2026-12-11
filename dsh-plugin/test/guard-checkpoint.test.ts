import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  DshContext,
  DshGuardDecision,
  DshToolDefinition,
  DshToolGuard,
  DshToolInvocation,
} from '../src/CordisTypes.ts';
import { apply, inject, name } from '../src/index.ts';

const __dirname = dirname(fileURLToPath(import.meta.url));
const TMP_WS = join(__dirname, '.tmp-workspace');

/** Lightweight Cordis-compatible mock context verifying guards, hooks, tools, and reversible effects. */
class MockCordisContext implements DshContext {
  readonly registeredTools = new Map<string, DshToolDefinition>();
  readonly guards = new Set<DshToolGuard>();
  readonly listeners = new Map<string, Set<(payload: DshToolInvocation) => void | Promise<void>>>();
  readonly #cleanups: Array<() => void> = [];

  readonly tools = {
    register: (tool: DshToolDefinition): (() => void) => {
      this.registeredTools.set(tool.name, tool);
      return () => {
        this.registeredTools.delete(tool.name);
      };
    },
    guard: (middleware: DshToolGuard): (() => void) => {
      this.guards.add(middleware);
      return () => {
        this.guards.delete(middleware);
      };
    },
  };

  on(event: string, listener: (payload: DshToolInvocation) => void | Promise<void>): () => void {
    const set = this.listeners.get(event) ?? new Set();
    set.add(listener);
    this.listeners.set(event, set);
    return () => {
      set.delete(listener);
    };
  }

  effect(callback: () => (() => void) | void): () => void {
    const cleanup = callback();
    const dispose = (): void => {
      if (typeof cleanup === 'function') {
        cleanup();
      }
    };
    this.#cleanups.push(dispose);
    return dispose;
  }

  async evaluateGuards(invocation: DshToolInvocation): Promise<DshGuardDecision> {
    for (const guard of this.guards) {
      const decision = await guard(invocation);
      if (decision !== undefined && decision.kind !== 'allow') {
        return decision;
      }
    }
    return { kind: 'allow' };
  }

  async emit(event: string, payload: DshToolInvocation): Promise<void> {
    for (const listener of this.listeners.get(event) ?? []) {
      await listener(payload);
    }
  }

  disposeAll(): void {
    for (const cleanup of this.#cleanups.splice(0).reverse()) {
      cleanup();
    }
  }
}

let passed = 0;
async function runTest(title: string, fn: () => Promise<void> | void): Promise<void> {
  await fn();
  passed += 1;
  process.stdout.write(`  ok    ${title}\n`);
}

await runTest('metadata exports match Cordis plugin conventions', () => {
  assert.equal(name, 'dsh-guard-checkpoint');
  assert.deepEqual(inject, ['tools']);
});

await runTest('guard policy blocks destructive shell commands and sensitive path writes', async () => {
  const ctx = new MockCordisContext();
  apply(ctx, { workspaceRoot: TMP_WS });

  const rmRoot = await ctx.evaluateGuards({ name: 'bash', args: { command: 'rm -rf /' } });
  assert.equal(rmRoot.kind, 'deny');

  const forcePush = await ctx.evaluateGuards({
    name: 'run_command',
    args: { CommandLine: 'git push origin main --force' },
  });
  assert.equal(forcePush.kind, 'deny');

  const recursiveRm = await ctx.evaluateGuards({
    name: 'bash',
    args: { command: 'rm -r ./build' },
  });
  assert.equal(recursiveRm.kind, 'confirm');

  const envWrite = await ctx.evaluateGuards({
    name: 'write_file',
    args: { path: 'config/.env.production' },
  });
  assert.equal(envWrite.kind, 'deny');

  const safeCmd = await ctx.evaluateGuards({ name: 'bash', args: { command: 'npm test' } });
  assert.equal(safeCmd.kind, 'allow');

  const safeWrite = await ctx.evaluateGuards({
    name: 'write_file',
    args: { path: 'src/app.ts' },
  });
  assert.equal(safeWrite.kind, 'allow');
});

await runTest('auto-checkpoint + diff + rollback restores modified files and deletes newly added files', async () => {
  rmSync(TMP_WS, { recursive: true, force: true });
  mkdirSync(join(TMP_WS, 'src'), { recursive: true });
  const existingFile = join(TMP_WS, 'src', 'app.ts');
  const newFile = join(TMP_WS, 'src', 'extra.ts');
  writeFileSync(existingFile, 'export const version = 1;\n', 'utf8');

  const ctx = new MockCordisContext();
  apply(ctx, { workspaceRoot: TMP_WS });

  // Step 1: agent edits `src/app.ts` (pre-execute hook auto-snapshots version 1 -> cp-001)
  await ctx.emit('tools/pre-execute', { name: 'edit_file', args: { path: 'src/app.ts' } });
  writeFileSync(existingFile, 'export const version = 2;\n', 'utf8');

  // Step 2: agent creates `src/extra.ts` (pre-execute hook records non-existence -> cp-002)
  await ctx.emit('tools/pre-execute', { name: 'write_file', args: { path: 'src/extra.ts' } });
  writeFileSync(newFile, 'export const extra = true;\n', 'utf8');

  const listTool = ctx.registeredTools.get('checkpoint_list')!;
  const listOut = await listTool.execute({});
  assert.ok('content' in listOut && listOut.content.includes('cp-001'));
  assert.ok('content' in listOut && listOut.content.includes('cp-002'));

  const diffTool = ctx.registeredTools.get('checkpoint_diff')!;
  const diff1 = await diffTool.execute({ checkpointId: 'cp-001' });
  assert.ok('content' in diff1 && diff1.content.includes('[MODIFIED] src/app.ts'));
  const diff2 = await diffTool.execute({ checkpointId: 'cp-002' });
  assert.ok('content' in diff2 && diff2.content.includes('[ADDED] src/extra.ts'));

  // Roll back all the way to cp-001: restores app.ts to v1 AND removes newly created extra.ts!
  const rollbackTool = ctx.registeredTools.get('checkpoint_rollback')!;
  const rbOut = await rollbackTool.execute({ checkpointId: 'cp-001' });
  assert.ok('content' in rbOut && rbOut.content.includes('restored 1 file(s), removed 1 newly created file(s)'));
  assert.equal(readFileSync(existingFile, 'utf8'), 'export const version = 1;\n');
  assert.equal(existsSync(newFile), false);

  rmSync(TMP_WS, { recursive: true, force: true });
});

await runTest('Cordis reversible effect cleans up all tools, guards, and listeners on unload', () => {
  const ctx = new MockCordisContext();
  apply(ctx, { workspaceRoot: TMP_WS });

  assert.equal(ctx.registeredTools.size, 4);
  assert.equal(ctx.guards.size, 1);
  assert.equal(ctx.listeners.get('tools/pre-execute')?.size, 1);

  ctx.disposeAll();

  assert.equal(ctx.registeredTools.size, 0);
  assert.equal(ctx.guards.size, 0);
  assert.equal(ctx.listeners.get('tools/pre-execute')?.size, 0);
});

process.stdout.write(`\n${passed}/${passed} dsh-guard-checkpoint tests passed\n`);
