// The items the canvas edits in the current step: peaks, baseline anchors or markup.
// Both the canvas and the sidebar change them through these operations.

import { stepInfo, type ItemList } from '../config/steps';
import { DEFAULT_TEXT } from '../domain/markup';
import type { AxisId, CornerKey, Item, MarkupItem, Unsaved, UV, XY } from '../domain/types';
import { commit } from './history';
import { session, takeId } from './session';
import { keepSelected, select, ui } from './ui';

/** The list the current step edits, or null if it edits none. */
export const currentList = (): ItemList | null => stepInfo(session.step).items ?? null;

/** The items of the current step (empty on steps without items). */
export function currentItems(): readonly Item[] {
  const list = currentList();
  if (list === 'baseline') return session.baseline ?? [];
  if (list === 'markup') return session.markup;
  if (list === 'points') return session.points;
  return [];
}

const historyFor = (list: ItemList) => ({ points: 'peaks', baseline: 'baseline', markup: 'markup' } as const)[list];

/** Add an item at a plot position: a peak, an anchor or a text, by step. Returns its id, selected. */
export function addItemAt({ u, v }: UV): { id: number; list: ItemList } | null {
  const list = currentList();
  if (!list) return null;
  const id = takeId();
  if (list === 'baseline') session.baseline = [...(session.baseline ?? []), { id, u, v }];
  else if (list === 'markup') session.markup.push({ id, kind: 'text', u, v, ...DEFAULT_TEXT });
  else session.points.push({ id, u, v, intensity: null, width: null, shoulder: false, split: false, assignments: [] });
  select([id]);
  commit(historyFor(list));
  return { id, list };
}

/** Add a markup item that was made elsewhere (a picture or structure), selected. */
export function addMarkup(item: Unsaved<MarkupItem>) {
  const id = takeId();
  session.markup.push({ ...item, id } as MarkupItem);
  select([id]);
  commit('markup');
  return id;
}

export function deleteItems(ids: readonly number[]) {
  const list = currentList();
  if (!list || !ids.length) return;
  const doomed = new Set(ids);
  if (list === 'baseline') session.baseline = (session.baseline ?? []).filter((item) => !doomed.has(item.id));
  if (list === 'points') session.points = session.points.filter((item) => !doomed.has(item.id));
  if (list === 'markup') session.markup = session.markup.filter((item) => !doomed.has(item.id));
  keepSelected(new Set(currentItems().map((item) => item.id)));
  commit(historyFor(list));
}

export const selectAll = () => select(currentItems().map((item) => item.id));

/** Where the selected items are now, to move them from. */
export function selectedPositions(): Map<number, UV> {
  const selected = new Set(ui.selection);
  return new Map(currentItems().filter((item) => selected.has(item.id)).map((item) => [item.id, { u: item.u, v: item.v }]));
}

/** Move items: each to its origin plus (du, dv). */
export function moveItems(origins: ReadonlyMap<number, UV>, du = 0, dv = 0) {
  for (const item of currentItems()) {
    const origin = origins.get(item.id);
    if (origin) {
      item.u = origin.u + du;
      item.v = origin.v + dv;
    }
  }
}

export function moveCorner(key: CornerKey, at: XY) {
  if (session.corners) session.corners[key] = { x: at.x, y: at.y };
}

export function moveTick(axis: AxisId, index: number, pos: number) {
  session.axes[axis].ticks[index].pos = pos;
}

/** Change a markup item's place, size or crop (resizing and cropping on the canvas). */
export function reshapeMarkup(id: number, fields: Partial<Pick<MarkupItem, 'u' | 'v'> & { w: number; size: number; aspect: number; crop: { x: number; y: number; w: number; h: number } }>) {
  const item = session.markup.find((entry) => entry.id === id);
  if (item) Object.assign(item, fields);
}

export const markupById = (id: number | null) => (id === null ? null : session.markup.find((item) => item.id === id) ?? null);

/** Add an assignment to a peak, after any it has, or take it away if it has it. */
export function toggleAssignment(peakId: number, entryId: string) {
  const point = session.points.find((p) => p.id === peakId);
  if (!point) return;
  point.assignments = point.assignments.includes(entryId)
    ? point.assignments.filter((id) => id !== entryId)
    : [...point.assignments, entryId];
  commit('peaks');
}

/** Make one of a peak's assignments its main one: first in the list. */
export function makeMainAssignment(peakId: number, entryId: string) {
  const point = session.points.find((p) => p.id === peakId);
  if (!point?.assignments.includes(entryId)) return;
  point.assignments = [entryId, ...point.assignments.filter((id) => id !== entryId)];
  commit('peaks');
}
