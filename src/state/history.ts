// Undo and redo: one history for each part of the session (the frame, each axis, the
// baseline, the peaks and the markup). Ctrl+Z works on the current step's history.
//
// A history keeps JSON snapshots. Changes are recorded once they settle: a short pause
// after typing, or the end of a drag, grab or run of nudges (see Gesture in ui.ts).

import { computed, reactive, watch } from 'vue';
import { stepInfo, type HistoryKey } from '../config/steps';
import { session } from './session';
import { keepSelected, ui } from './ui';

const SETTLE_MS = 350;

class History {
  private readonly stacks = reactive({ undo: [] as string[], redo: [] as string[] }); // reactive: buttons enable and disable
  private current: string;

  constructor(private readonly read: () => string, private readonly write: (snapshot: string) => void, private readonly limit = 200) {
    this.current = read();
  }

  get canUndo() { return this.stacks.undo.length > 0; }
  get canRedo() { return this.stacks.redo.length > 0; }

  /** Record a finished change. Does nothing if the state is unchanged. */
  commit() {
    const now = this.read();
    if (now === this.current) return;
    this.stacks.undo.push(this.current);
    if (this.stacks.undo.length > this.limit) this.stacks.undo.shift();
    this.stacks.redo.length = 0;
    this.current = now;
  }

  undo() {
    this.commit();
    const snapshot = this.stacks.undo.pop();
    if (snapshot === undefined) return;
    this.stacks.redo.push(this.current);
    this.restore(snapshot);
  }

  redo() {
    this.commit();
    const snapshot = this.stacks.redo.pop();
    if (snapshot === undefined) return;
    this.stacks.undo.push(this.current);
    this.restore(snapshot);
  }

  /** Forget everything, e.g. when a new image is loaded. */
  reset() {
    this.stacks.undo.length = 0;
    this.stacks.redo.length = 0;
    this.current = this.read();
  }

  private restore(snapshot: string) {
    this.current = snapshot;
    this.write(snapshot);
  }
}

/** Lists of items: restoring one also drops vanished items from the selection. */
function restoreItems(key: 'points' | 'markup', json: string) {
  session[key] = JSON.parse(json);
  keepSelected(new Set(session[key].map((item) => item.id)));
}

const histories: Record<HistoryKey, History> = {
  frame: new History(() => JSON.stringify(session.corners), (json) => { session.corners = JSON.parse(json); }),
  x: new History(() => JSON.stringify(session.axes.x), (json) => { session.axes.x = JSON.parse(json); }),
  y: new History(() => JSON.stringify(session.axes.y), (json) => { session.axes.y = JSON.parse(json); }),
  baseline: new History(() => JSON.stringify(session.baseline), (json) => {
    session.baseline = JSON.parse(json);
    keepSelected(new Set((session.baseline ?? []).map((item) => item.id)));
  }),
  peaks: new History(() => JSON.stringify(session.points), (json) => restoreItems('points', json)),
  markup: new History(() => JSON.stringify(session.markup), (json) => restoreItems('markup', json)),
};

/** What each history covers, for watching it. */
const SOURCES: Record<HistoryKey, () => unknown> = {
  frame: () => session.corners,
  x: () => session.axes.x,
  y: () => session.axes.y,
  baseline: () => session.baseline,
  peaks: () => session.points,
  markup: () => session.markup,
};

const pending = new Map<HistoryKey, ReturnType<typeof setTimeout>>();

function schedule(key: HistoryKey) {
  clearTimeout(pending.get(key));
  pending.delete(key);
  if (ui.gesture !== 'idle') return; // the gesture's end records it
  pending.set(key, setTimeout(() => { pending.delete(key); histories[key].commit(); }, SETTLE_MS));
}

/** Record every change still waiting to settle. */
export function commitPending() {
  for (const [key, timer] of pending) {
    clearTimeout(timer);
    histories[key].commit();
  }
  pending.clear();
}

/** Record a change now, e.g. a deletion or a choice from a menu. */
export function commit(key: HistoryKey) {
  clearTimeout(pending.get(key));
  pending.delete(key);
  histories[key].commit();
}

/** Forget all undo steps, e.g. when a new image is loaded. */
export function resetHistories() {
  for (const timer of pending.values()) clearTimeout(timer);
  pending.clear();
  for (const history of Object.values(histories)) history.reset();
}

export function resetHistory(key: HistoryKey) {
  histories[key].reset();
}

const activeKey = () => stepInfo(session.step).history;
const active = computed(() => {
  const key = activeKey();
  return key ? histories[key] : null;
});

export const canUndo = computed(() => !!active.value?.canUndo);
export const canRedo = computed(() => !!active.value?.canRedo);

export function undo() {
  commitPending();
  active.value?.undo();
}

export function redo() {
  commitPending();
  active.value?.redo();
}

/** Start recording changes. Called once saved work has been loaded. */
export function startHistories() {
  resetHistories();
  for (const key of Object.keys(SOURCES) as HistoryKey[]) {
    watch(SOURCES[key], () => schedule(key), { deep: true });
  }
  // A gesture's end is one undo step for the step it happened in.
  watch(() => ui.gesture, (gesture) => {
    const key = activeKey();
    if (gesture === 'idle' && key) commit(key);
  });
  // Leaving a step records what was waiting to settle, so it isn't split by the next step's edits.
  watch(() => session.step, commitPending, { flush: 'sync' });
}
