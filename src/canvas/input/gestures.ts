// Gestures: what a press on the canvas turns into, and what moving the pointer then does.
//
// A gesture is one of a fixed set of kinds, each carrying exactly what it needs. Only one
// can be under way; when none is, the canvas is idle.

import type { DeepReadonly } from 'vue';
import { clamp, plotToView, viewToPlot } from '../../domain/geometry';
import type { AxisId, CornerKey, MarkupItem, PlotLayout, UV, XY } from '../../domain/types';
import { markupNode } from '../../render/markup-node';
import type { Camera } from '../camera';
import type { CanvasEdits, CanvasReads } from '../context';
import type { Box } from '../scene/context';
import { uncroppedBox, type CropEdge } from '../scene/markup';

/** Screen pixels a click may wander before it counts as a drag. */
export const CLICK_TOLERANCE = 3;

export type CanvasGesture =
  /** Space+drag or the middle button: moves the view. */
  | { type: 'pan'; startClient: XY; startCamera: XY }
  | { type: 'corner'; key: CornerKey }
  | { type: 'tick'; axis: AxisId; index: number }
  /** Dragging the selected items. They only move once the pointer has left CLICK_TOLERANCE. */
  | { type: 'items'; start: XY; startClient: XY; origins: Map<number, UV>; moved: boolean }
  /** G: the selection follows the pointer until a click or Enter (or Esc cancels). */
  | { type: 'grab'; start: XY; origins: Map<number, UV> }
  /** Selecting with a box on empty space. */
  | { type: 'box'; start: XY; end: XY; startClient: XY; additive: boolean }
  /** A corner of the selected markup item: scales it about the opposite corner. */
  | { type: 'resize'; id: number; box: Box; fixed: XY; signX: 1 | -1; signY: 1 | -1; origin: { size?: number; w?: number } }
  /** An edge of a crop, or the crop itself ('move'). start is [left, top, right, bottom]. */
  | { type: 'crop'; id: number; edge: CropEdge | 'move'; full: Box; start: [number, number, number, number]; at: XY; startClient: XY };

/** Whether a gesture changes the session (so is one undo step), as opposed to the view or the selection. */
export const editsSession = (gesture: { type: CanvasGesture['type'] }) => gesture.type !== 'pan' && gesture.type !== 'box';

export const movedPastTolerance = (startClient: XY, point: XY) =>
  Math.hypot(point.x - startClient.x, point.y - startClient.y) > CLICK_TOLERANCE;

export interface GestureHost {
  read: CanvasReads;
  edits: CanvasEdits;
  camera: Camera;
  layout(): PlotLayout;
  imageSize(): { width: number; height: number };
  /** Magnify around a point in world pixels. */
  magnify(at: XY): void;
}

export const findMarkup = (read: CanvasReads, id: number) => read.session.markup.find((item) => item.id === id) as DeepReadonly<MarkupItem> | undefined;

/** Start a resize from a corner handle of an item. */
export function resizeGesture(host: GestureHost, id: number, corner: string): CanvasGesture | null {
  const item = findMarkup(host.read, id);
  if (!item) return null;
  const box = markupNode(item as MarkupItem, host.layout()).getClientRect();
  const signX = corner[1] === 'r' ? 1 : -1;
  const signY = corner[0] === 'b' ? 1 : -1;
  // The opposite corner stays where it is.
  const fixed = { x: box.x + (signX > 0 ? 0 : box.width), y: box.y + (signY > 0 ? 0 : box.height) };
  return { type: 'resize', id, box, fixed, signX, signY, origin: { size: 'size' in item ? item.size : undefined, w: 'w' in item ? item.w : undefined } };
}

/** Start dragging a crop edge (or the crop itself). */
export function cropGesture(host: GestureHost, id: number, edge: CropEdge | 'move', at: XY, startClient: XY): CanvasGesture | null {
  const item = findMarkup(host.read, id);
  if (!item) return null;
  const node = markupNode(item as MarkupItem, host.layout());
  const full = uncroppedBox(item, node);
  const start: [number, number, number, number] = [node.x(), node.y(), node.x() + node.width(), node.y() + node.height()];
  return { type: 'crop', id, edge, full, start, at, startClient };
}

/** Apply a pointer move (`at`, world pixels) to the gesture under way. Returns the gesture as it now is. */
export function moveGesture(host: GestureHost, gesture: CanvasGesture, at: XY, virtualClient: XY | null): CanvasGesture {
  const { edits, read } = host;
  switch (gesture.type) {
    case 'corner': {
      const { width, height } = host.imageSize();
      const corner = { x: clamp(at.x, 0, width), y: clamp(at.y, 0, height) };
      edits.moveCorner(gesture.key, corner);
      host.magnify(corner);
      return gesture;
    }
    case 'tick': {
      const layout = host.layout();
      const { u, v } = viewToPlot(layout, at.x, at.y);
      const limit = read.settings.marginPercent / 100;
      const pos = clamp(gesture.axis === 'x' ? u : v, -limit, 1 + limit);
      edits.moveTick(gesture.axis, gesture.index, pos);
      // Magnify where the tick meets its axis (its handle), not the pointer, which may be anywhere along the line.
      host.magnify(gesture.axis === 'x' ? plotToView(layout, pos, 0) : plotToView(layout, 0, pos));
      return gesture;
    }
    case 'items': {
      if (!gesture.moved && !(virtualClient && movedPastTolerance(gesture.startClient, virtualClient))) return gesture;
      moveSelection(host, gesture.origins, gesture.start, at);
      return gesture.moved ? gesture : { ...gesture, moved: true };
    }
    case 'grab':
      moveSelection(host, gesture.origins, gesture.start, at);
      return gesture;
    case 'resize':
      resizeItem(host, gesture, at);
      return gesture;
    case 'crop':
      cropItem(host, gesture, at);
      return gesture;
    case 'box':
      return { ...gesture, end: at };
    case 'pan':
      return gesture;
  }
}

/** Move items by how far the pointer has gone since `start` (world pixels). */
export function moveSelection(host: GestureHost, origins: ReadonlyMap<number, UV>, start: XY, at: XY) {
  const { plot } = host.layout();
  host.edits.moveItems(origins, (at.x - start.x) / plot.w, -(at.y - start.y) / plot.h);
}

/** Scale the item being resized so the dragged corner follows the pointer; the opposite corner stays put. */
function resizeItem(host: GestureHost, gesture: Extract<CanvasGesture, { type: 'resize' }>, at: XY) {
  const { box, fixed, signX, signY, origin, id } = gesture;
  const item = findMarkup(host.read, id);
  if (!item) return;
  // How far along the box's diagonal the pointer is, as a multiple of the box.
  const along = ((at.x - fixed.x) * signX * box.width + (at.y - fixed.y) * signY * box.height)
    / (box.width ** 2 + box.height ** 2);
  const factor = Math.max(along, host.camera.px(12) / Math.min(box.width, box.height));
  const width = box.width * factor;
  const height = box.height * factor;
  const left = signX > 0 ? fixed.x : fixed.x - width;
  const top = signY > 0 ? fixed.y : fixed.y - height;
  const { plot } = host.layout();
  const place = { u: (left - plot.x) / plot.w, v: 1 - (top - plot.y) / plot.h };
  if (item.kind === 'text') host.edits.reshapeMarkup(id, { ...place, size: origin.size! * factor });
  else host.edits.reshapeMarkup(id, { ...place, w: origin.w! * factor });
}

/** Move the dragged crop edges (or the whole crop) with the pointer, within the picture. */
function cropItem(host: GestureHost, gesture: Extract<CanvasGesture, { type: 'crop' }>, at: XY) {
  const { full, start, edge } = gesture;
  const min = host.camera.px(12);
  let [left, top, right, bottom] = start;
  const dx = at.x - gesture.at.x;
  const dy = at.y - gesture.at.y;
  if (edge === 'move') {
    const shiftX = clamp(dx, full.x - left, full.x + full.width - right);
    const shiftY = clamp(dy, full.y - top, full.y + full.height - bottom);
    [left, right, top, bottom] = [left + shiftX, right + shiftX, top + shiftY, bottom + shiftY];
  } else {
    if (edge.includes('l')) left = clamp(left + dx, full.x, right - min);
    if (edge.includes('r')) right = clamp(right + dx, left + min, full.x + full.width);
    if (edge.includes('t')) top = clamp(top + dy, full.y, bottom - min);
    if (edge.includes('b')) bottom = clamp(bottom + dy, top + min, full.y + full.height);
  }
  const { plot } = host.layout();
  host.edits.reshapeMarkup(gesture.id, {
    crop: { x: (left - full.x) / full.width, y: (top - full.y) / full.height, w: (right - left) / full.width, h: (bottom - top) / full.height },
    u: (left - plot.x) / plot.w,
    v: 1 - (top - plot.y) / plot.h,
    w: (right - left) / plot.w,
    aspect: (bottom - top) / (right - left),
  });
}
