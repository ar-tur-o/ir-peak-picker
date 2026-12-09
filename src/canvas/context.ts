// What the canvas reads and what it may change. The app hands these in (see ui/workspace.ts);
// the canvas imports no app state of its own, so this file is the whole of its contract.

import type { DeepReadonly } from 'vue';
import type { Step } from '../config/steps';
import type { AxisFit } from '../domain/axis';
import type { AxisId, CornerKey, Item, PlotLayout, UV, XY } from '../domain/types';
import type { Session } from '../state/session';
import type { Settings } from '../state/settings';
import type { ActiveTick, Gesture } from '../state/ui';

/** Read-only views of the state the canvas draws. Reading them inside a draw tracks them. */
export interface CanvasReads {
  session: DeepReadonly<Session>;
  settings: DeepReadonly<Settings>;
  ui: {
    readonly selection: readonly number[];
    readonly activeTick: Readonly<ActiveTick> | null;
    readonly activeCorner: CornerKey | null;
    readonly cropping: number | null;
    readonly gesture: Gesture;
  };
  step(): Step;
  models(): { x: AxisFit; y: AxisFit };
  /** The current step's items: peaks, anchors or markup. */
  items(): readonly DeepReadonly<Item>[];
  /** How much of the canvas the floating sidebar hides, in CSS pixels. */
  covered(): Covered;
}

/** The part of the canvas a floating card hides: its right edge (wide windows) or its bottom (a sheet, narrow ones). */
export interface Covered { right: number; bottom: number }

/** Everything the canvas may change. */
export interface CanvasEdits {
  moveCorner(key: CornerKey, at: XY): void;
  moveTick(axis: AxisId, index: number, pos: number): void;
  /** The selected items' positions now. */
  selectedPositions(): Map<number, UV>;
  /** Move items to their origins plus (du, dv). */
  moveItems(origins: ReadonlyMap<number, UV>, du?: number, dv?: number): void;
  reshapeMarkup(id: number, fields: { u?: number; v?: number; w?: number; size?: number; aspect?: number; crop?: { x: number; y: number; w: number; h: number } }): void;
  addItemAt(at: UV): void;
  select(ids: readonly number[]): void;
  toggleSelected(id: number): void;
  setActiveCorner(corner: CornerKey | null): void;
  setActiveTick(tick: ActiveTick | null): void;
  setGesture(gesture: Gesture): void;
  setMagnifying(on: boolean): void;
  setZoom(zoom: number): void;
  closeAssignments(): void;
  /** Double-clicks on items. */
  openAssignments(id: number): void;
  editMarkup(id: number): void;
  startCrop(id: number): void;
  stopCropping(): void;
}

/** What the canvas shows: nothing, the scan (layout null) or the straightened plot. */
export interface Background {
  image: HTMLImageElement | HTMLCanvasElement;
  layout: PlotLayout | null;
}
