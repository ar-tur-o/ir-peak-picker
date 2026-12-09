// Markup: text, images and structures. In Markup they can be selected, moved and resized
// (a single selected item gets corner handles) and images cropped; elsewhere they are a
// faint, inert reference.

import Konva from 'konva';
import type { DeepReadonly } from 'vue';
import type { MarkupItem } from '../../domain/types';
import { PLOT_COLORS } from '../../render/colors';
import { markupNode } from '../../render/markup-node';
import type { Box, SceneContext } from './context';

export type CropEdge = 'tl' | 't' | 'tr' | 'r' | 'br' | 'b' | 'bl' | 'l';
const CROP_EDGES: readonly CropEdge[] = ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'];
const RESIZE_CORNERS = ['tl', 'tr', 'bl', 'br'] as const;

export function drawMarkup(group: Konva.Group, scene: SceneContext, editable: boolean) {
  const layout = scene.layout();
  const px = (n: number) => scene.camera.px(n);
  const { session, ui } = scene.read;
  const selected = new Set(editable ? ui.selection : []);
  const gesture = scene.gesture();
  if (editable) {
    scene.handles.resizeCorners = [];
    scene.handles.cropFrame = null;
  }

  for (const item of session.markup) {
    const node = markupNode(item as MarkupItem, layout, { onLoad: scene.invalidate, opacity: editable ? 1 : 0.45, detail: scene.detail() });
    if (!scene.onScreen(node.x(), node.y(), node.width(), node.height())) continue;
    if (!editable) {
      node.listening(false);
      group.add(node);
      continue;
    }
    if (item.id === ui.cropping && item.kind === 'image') {
      drawCropping(group, scene, item, node);
      continue;
    }
    node.setAttrs({ kind: 'item', itemId: item.id });
    group.add(node);
    if (!selected.has(item.id)) continue;

    const box = boxOf(node);
    group.add(new Konva.Rect({ ...box, stroke: PLOT_COLORS.active, strokeWidth: px(1.5), dash: [px(4), px(3)], listening: false }));
    if (ui.selection.length === 1 && (!gesture || gesture.type === 'resize')) addResizeHandles(group, scene, item.id, box);
  }
}

const boxOf = (node: Konva.Node): Box => ({ x: node.x(), y: node.y(), width: node.width(), height: node.height() });

/** The whole picture's box, where it would be uncropped. The crop is the box `node` covers. */
export function uncroppedBox(item: DeepReadonly<MarkupItem>, node: Konva.Node): Box {
  const crop = ('crop' in item && item.crop) || { x: 0, y: 0, w: 1, h: 1 };
  const width = node.width() / crop.w;
  const height = node.height() / crop.h;
  return { x: node.x() - crop.x * width, y: node.y() - crop.y * height, width, height };
}

/** Crop mode: the whole picture faintly, the kept part at full strength, and handles on its edges. */
function drawCropping(group: Konva.Group, scene: SceneContext, item: DeepReadonly<MarkupItem>, node: Konva.Shape) {
  const layout = scene.layout();
  const px = (n: number) => scene.camera.px(n);
  const full = uncroppedBox(item, node);
  const { plot } = layout;
  const whole = markupNode(
    { ...(item as MarkupItem), crop: undefined, u: (full.x - plot.x) / plot.w, v: 1 - (full.y - plot.y) / plot.h, w: full.width / plot.w, aspect: full.height / full.width } as MarkupItem,
    layout, { detail: scene.detail() },
  );
  whole.opacity(0.3);
  whole.listening(false);
  group.add(whole);
  node.setAttrs({ kind: 'crop', edge: 'move', itemId: item.id });
  group.add(node);

  const box = boxOf(node);
  scene.handles.cropFrame = box;
  group.add(new Konva.Rect({ ...box, stroke: PLOT_COLORS.active, strokeWidth: px(1.5), listening: false }));
  const size = px(9);
  for (const { edge, x, y } of cropHandles(box)) {
    group.add(new Konva.Rect({
      x: x - size / 2, y: y - size / 2, width: size, height: size,
      fill: PLOT_COLORS.active, stroke: '#fff', strokeWidth: px(1.5), hitStrokeWidth: px(8),
      kind: 'crop', edge, itemId: item.id,
    }));
  }
}

/** The eight crop handles of a box: corners and the middles of the sides. */
export function cropHandles(box: Box): { edge: CropEdge; x: number; y: number }[] {
  const xs = { l: box.x, m: box.x + box.width / 2, r: box.x + box.width };
  const ys = { t: box.y, m: box.y + box.height / 2, b: box.y + box.height };
  return CROP_EDGES.map((edge) => ({
    edge,
    x: xs[edge.includes('l') ? 'l' : edge.includes('r') ? 'r' : 'm'],
    y: ys[edge.includes('t') ? 't' : edge.includes('b') ? 'b' : 'm'],
  }));
}

/** Corner handles that scale the selected item, keeping its proportions. */
function addResizeHandles(group: Konva.Group, scene: SceneContext, itemId: number, box: Box) {
  const px = (n: number) => scene.camera.px(n);
  const size = px(9);
  for (const corner of RESIZE_CORNERS) {
    const x = box.x + (corner[1] === 'r' ? box.width : 0);
    const y = box.y + (corner[0] === 'b' ? box.height : 0);
    scene.handles.resizeCorners.push({ corner, x, y });
    group.add(new Konva.Rect({
      x: x - size / 2, y: y - size / 2, width: size, height: size,
      fill: '#fff', stroke: PLOT_COLORS.active, strokeWidth: px(1.5), hitStrokeWidth: px(8),
      kind: 'resize', corner, itemId,
    }));
  }
}
