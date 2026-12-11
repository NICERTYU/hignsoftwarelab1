import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';

export interface FileSnapshot {
  readonly relativePath: string;
  readonly existed: boolean;
  readonly content: string | null;
}

export interface CheckpointEntry {
  readonly id: string;
  readonly createdAt: string;
  readonly label: string;
  readonly triggerTool: string;
  readonly snapshots: readonly FileSnapshot[];
}

export interface CheckpointDiffEntry {
  readonly path: string;
  readonly status: 'unchanged' | 'modified' | 'added' | 'deleted';
}

export interface RollbackSummary {
  readonly checkpointId: string;
  readonly restoredFiles: readonly string[];
  readonly removedFiles: readonly string[];
}

/**
 * Memento-based file checkpoint store for safe agent rollback.
 *
 * Captures the exact pre-mutation state of target files (including whether a
 * file existed before creation) so any agent tool mistake can be rolled back
 * in one step.
 */
export class CheckpointStore {
  readonly #workspaceRoot: string;
  readonly #maxCheckpoints: number;
  readonly #checkpoints: CheckpointEntry[] = [];
  #sequence = 0;

  constructor(workspaceRoot: string, maxCheckpoints = 30) {
    this.#workspaceRoot = resolve(workspaceRoot);
    this.#maxCheckpoints = Math.max(1, maxCheckpoints);
  }

  /** Creates a new checkpoint capturing the current disk state of `paths`. */
  createCheckpoint(
    label: string,
    triggerTool: string,
    paths: readonly string[],
  ): CheckpointEntry {
    this.#sequence += 1;
    const id = `cp-${String(this.#sequence).padStart(3, '0')}`;
    const uniqueRelPaths = [...new Set(paths.map((p) => this.#toWorkspaceRelative(p)))].sort();

    const snapshots: FileSnapshot[] = [];
    for (const relPath of uniqueRelPaths) {
      const absPath = resolve(this.#workspaceRoot, relPath);
      if (existsSync(absPath)) {
        snapshots.push({
          relativePath: relPath,
          existed: true,
          content: readFileSync(absPath, 'utf8'),
        });
      } else {
        snapshots.push({
          relativePath: relPath,
          existed: false,
          content: null,
        });
      }
    }

    const entry: CheckpointEntry = {
      id,
      createdAt: new Date().toISOString(),
      label,
      triggerTool,
      snapshots,
    };
    this.#checkpoints.push(entry);
    while (this.#checkpoints.length > this.#maxCheckpoints) {
      this.#checkpoints.shift();
    }
    return entry;
  }

  listCheckpoints(): readonly CheckpointEntry[] {
    return [...this.#checkpoints];
  }

  /** Compares recorded snapshot contents against current files on disk. */
  diffCheckpoint(checkpointId: string): readonly CheckpointDiffEntry[] {
    const entry = this.#requireCheckpoint(checkpointId);
    const diffs: CheckpointDiffEntry[] = [];
    for (const snapshot of entry.snapshots) {
      const absPath = resolve(this.#workspaceRoot, snapshot.relativePath);
      const existsNow = existsSync(absPath);
      if (!snapshot.existed && existsNow) {
        diffs.push({ path: snapshot.relativePath, status: 'added' });
      } else if (snapshot.existed && !existsNow) {
        diffs.push({ path: snapshot.relativePath, status: 'deleted' });
      } else if (!snapshot.existed && !existsNow) {
        diffs.push({ path: snapshot.relativePath, status: 'unchanged' });
      } else {
        const currentContent = readFileSync(absPath, 'utf8');
        diffs.push({
          path: snapshot.relativePath,
          status: currentContent === snapshot.content ? 'unchanged' : 'modified',
        });
      }
    }
    return diffs;
  }

  /** Restores all files tracked in `checkpointId` (and later checkpoints) back to `checkpointId`. */
  rollbackCheckpoint(checkpointId: string): RollbackSummary {
    const targetIndex = this.#checkpoints.findIndex((cp) => cp.id === checkpointId);
    if (targetIndex < 0) {
      throw new Error(`unknown checkpoint: ${checkpointId}`);
    }

    // Apply snapshots in reverse chronological order down to `targetIndex` so
    // earlier pre-mutation snapshots win when the same file changed multiple times.
    const earliestByPath = new Map<string, FileSnapshot>();
    for (let i = this.#checkpoints.length - 1; i >= targetIndex; i -= 1) {
      const cp = this.#checkpoints[i] as CheckpointEntry;
      for (const snap of cp.snapshots) {
        earliestByPath.set(snap.relativePath, snap);
      }
    }

    const restoredFiles: string[] = [];
    const removedFiles: string[] = [];
    for (const snap of earliestByPath.values()) {
      const absPath = resolve(this.#workspaceRoot, snap.relativePath);
      if (snap.existed) {
        mkdirSync(dirname(absPath), { recursive: true });
        writeFileSync(absPath, snap.content ?? '', 'utf8');
        restoredFiles.push(snap.relativePath);
      } else if (existsSync(absPath)) {
        rmSync(absPath, { force: true });
        removedFiles.push(snap.relativePath);
      }
    }

    return {
      checkpointId,
      restoredFiles: restoredFiles.sort(),
      removedFiles: removedFiles.sort(),
    };
  }

  #requireCheckpoint(checkpointId: string): CheckpointEntry {
    const found = this.#checkpoints.find((cp) => cp.id === checkpointId);
    if (found === undefined) {
      throw new Error(`unknown checkpoint: ${checkpointId}`);
    }
    return found;
  }

  #toWorkspaceRelative(inputPath: string): string {
    const abs = isAbsolute(inputPath) ? resolve(inputPath) : resolve(this.#workspaceRoot, inputPath);
    const rel = relative(this.#workspaceRoot, abs).split(sep).join('/');
    if (rel.startsWith('..') || rel.length === 0) {
      throw new Error(`path outside workspace root: ${inputPath}`);
    }
    return rel;
  }
}
