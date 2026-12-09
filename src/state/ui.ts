// Short-lived state: what is selected, what the canvas is doing, messages. Never saved.
//
// The state is private to this module. Everyone else gets a read-only view (`ui`) and changes
// it through the actions below, so each change has a name and one place to look for it.

import { reactive, readonly } from 'vue';
import type { AxisId, CornerKey } from '../domain/types';

/**
 * What the pointer or keyboard is doing on the canvas. Undo steps are recorded only when
 * it is idle, so a whole drag, grab or run of nudges is one step.
 *   drag   a handle, tick, items or a crop edge follows the mouse button
 *   grab   G: the selection follows the pointer until a click or Enter
 *   nudge  arrow keys are moving something; it ends after a short pause
 */
export type Gesture = 'idle' | 'drag' | 'grab' | 'nudge';

export interface ActiveTick { axis: AxisId; index: number }

interface UiState {
  /** Ids of the selected items: peaks, baseline anchors or markup, depending on the step. */
  selection: number[];
  /** The tick being edited; arrow keys nudge it. */
  activeTick: ActiveTick | null;
  /** The frame corner last pressed; arrow keys nudge it. */
  activeCorner: CornerKey | null;
  gesture: Gesture;
  /** The magnifier is showing (the controls card steps aside for it). */
  magnifying: boolean;
  /** The peak whose assignment menu is open. */
  assignFor: number | null;
  /** The markup image whose crop is being edited. */
  cropping: number | null;
  /** Canvas zoom: screen pixels per image pixel. */
  zoom: number;
  storageAvailable: boolean;
  /** True once saved work has been loaded (or there was none). */
  restored: boolean;
  toast: string;
  /** What the app is busy with, shown on the canvas ('' when idle). */
  busy: string;
  /** Atoms of the expected structure to highlight: the group behind whatever the pointer is over. */
  highlightAtoms: readonly number[];
}

const state = reactive<UiState>({
  selection: [],
  activeTick: null,
  activeCorner: null,
  gesture: 'idle',
  magnifying: false,
  assignFor: null,
  cropping: null,
  zoom: 1,
  storageAvailable: true,
  restored: false,
  toast: '',
  busy: '',
  highlightAtoms: [],
});

export const ui = readonly(state);

export const isSelected = (id: number) => state.selection.includes(id);

export function select(ids: readonly number[]) {
  state.selection = [...ids];
}

export function toggleSelected(id: number) {
  state.selection = isSelected(id) ? state.selection.filter((other) => other !== id) : [...state.selection, id];
}

/** Drop ids that no longer exist (after an undo or a delete). */
export function keepSelected(existing: ReadonlySet<number>) {
  if (state.selection.some((id) => !existing.has(id))) state.selection = state.selection.filter((id) => existing.has(id));
}

export function setActiveTick(tick: ActiveTick | null) { state.activeTick = tick; }
export function setActiveCorner(corner: CornerKey | null) { state.activeCorner = corner; }
export function setGesture(gesture: Gesture) { state.gesture = gesture; }
export function setMagnifying(on: boolean) { state.magnifying = on; }
export function setZoom(zoom: number) { state.zoom = zoom; }
export function highlightAtoms(atoms: readonly number[]) { state.highlightAtoms = [...atoms]; }

export function openAssignments(id: number) {
  state.selection = [id];
  state.assignFor = id;
}
export function closeAssignments() { state.assignFor = null; }

export function startCropping(id: number) {
  state.selection = [id];
  state.cropping = id;
}
export function stopCropping() { state.cropping = null; }

export function setStorageAvailable(available: boolean) { state.storageAvailable = available; }
export function markRestored() { state.restored = true; }
export function setBusy(message: string) { state.busy = message; }

let toastTimer: ReturnType<typeof setTimeout> | undefined;
/** A short message at the bottom of the window, gone after a few seconds. */
export function toast(message: string) {
  state.toast = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { state.toast = ''; }, 3500);
}

/** What doesn't carry over to another step: the selection, the assignment menu and cropping. */
export function leaveStep() {
  state.selection = [];
  state.assignFor = null;
  state.cropping = null;
}

/** What doesn't carry over to a new image. */
export function forgetImage() {
  leaveStep();
  state.activeTick = null;
  state.activeCorner = null;
}
