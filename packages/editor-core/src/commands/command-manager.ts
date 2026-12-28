import { applyPatches, enablePatches, produceWithPatches, type Draft, type Patch } from 'immer';
import type { SceneGraph } from '../schema/scene-graph.js';

enablePatches();

export interface HistoryEntry {
  label: string;
  patches: Patch[];
  inversePatches: Patch[];
  timestamp: number;
}

export interface HistoryInfo {
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  undoLabels: string[];
  redoLabels: string[];
  inTransaction: boolean;
}

/**
 * Removes manifest entries no longer referenced by any icon node in the scene.
 * Ensures the credits report drops removed icons immediately.
 */
export function pruneUnusedAssets(draft: Draft<SceneGraph>): void {
  const used = new Set<string>();
  for (const id of draft.nodeOrder) {
    const node = draft.nodes[id];
    if (node && node.type === 'icon') {
      used.add(node.assetId);
    }
  }
  for (const assetId of Object.keys(draft.assetsManifest)) {
    if (!used.has(assetId)) {
      delete draft.assetsManifest[assetId];
    }
  }
}

/**
 * Immutable Scene Graph state controller using Immer JSON patches.
 * Continuous gestures (drag, resize, rotate) use beginTransaction/updateTransaction/commitTransaction
 * so dozens of pointermove updates compress into a SINGLE undo/redo entry.
 */
export class CommandManager {
  private state: SceneGraph;
  private undoStack: HistoryEntry[] = [];
  private redoStack: HistoryEntry[] = [];
  private maxHistory: number;
  private activeTx: { label: string; baseline: SceneGraph } | null = null;

  constructor(initialState: SceneGraph, maxHistory = 200) {
    this.state = initialState;
    this.maxHistory = maxHistory;
  }

  getState(): SceneGraph {
    return this.state;
  }

  reset(nextState: SceneGraph): void {
    this.state = nextState;
    this.undoStack = [];
    this.redoStack = [];
    this.activeTx = null;
  }

  execute(label: string, updater: (draft: Draft<SceneGraph>) => void): SceneGraph {
    if (this.activeTx) {
      return this.updateTransaction(updater);
    }
    const [nextState, patches, inversePatches] = produceWithPatches(this.state, updater);
    if (patches.length === 0) {
      return this.state;
    }
    this.state = nextState;
    this.pushEntry({ label, patches, inversePatches, timestamp: Date.now() });
    return this.state;
  }

  beginTransaction(label: string): void {
    if (this.activeTx) {
      this.commitTransaction();
    }
    this.activeTx = { label, baseline: this.state };
  }

  updateTransaction(updater: (draft: Draft<SceneGraph>) => void): SceneGraph {
    if (!this.activeTx) {
      throw new Error('Cannot updateTransaction without an active transaction.');
    }
    const [nextState] = produceWithPatches(this.state, updater);
    this.state = nextState;
    return this.state;
  }

  commitTransaction(): SceneGraph {
    if (!this.activeTx) return this.state;
    const { label, baseline } = this.activeTx;
    const finalSnapshot = this.state;
    this.activeTx = null;

    if (baseline === finalSnapshot) {
      return this.state;
    }

    const [, patches, inversePatches] = produceWithPatches(baseline, () => finalSnapshot);
    if (patches.length > 0) {
      this.pushEntry({ label, patches, inversePatches, timestamp: Date.now() });
    }
    return this.state;
  }

  cancelTransaction(): SceneGraph {
    if (!this.activeTx) return this.state;
    this.state = this.activeTx.baseline;
    this.activeTx = null;
    return this.state;
  }

  undo(): SceneGraph {
    if (this.activeTx) {
      this.cancelTransaction();
    }
    const entry = this.undoStack.pop();
    if (!entry) return this.state;
    this.state = applyPatches(this.state, entry.inversePatches);
    this.redoStack.push(entry);
    return this.state;
  }

  redo(): SceneGraph {
    if (this.activeTx) {
      this.cancelTransaction();
    }
    const entry = this.redoStack.pop();
    if (!entry) return this.state;
    this.state = applyPatches(this.state, entry.patches);
    this.undoStack.push(entry);
    return this.state;
  }

  getHistoryInfo(): HistoryInfo {
    return {
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      undoLabels: this.undoStack.map((e) => e.label),
      redoLabels: this.redoStack.map((e) => e.label),
      inTransaction: this.activeTx !== null
    };
  }

  private pushEntry(entry: HistoryEntry): void {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }
}
