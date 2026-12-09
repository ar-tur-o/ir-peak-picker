// Baseline, peaks and the selection box.

import Konva from 'konva';
import { baselineAt, sortedAnchors } from '../../domain/baseline';
import { plotToView } from '../../domain/geometry';
import { PLOT_COLORS } from '../../render/colors';
import type { SceneContext } from './context';
import { addLabel } from './shapes';

/**
 * The baseline: a line through its anchors, flat beyond the outer ones, across the
 * whole straightened image. Editable in the Baseline step; a dashed reference elsewhere.
 */
export function drawBaseline(group: Konva.Group, scene: SceneContext, editable: boolean) {
  const anchors = scene.read.session.baseline;
  if (!anchors?.length) return;
  const layout = scene.layout();
  const px = (n: number) => scene.camera.px(n);
  const edge = scene.read.settings.marginPercent / 100;
  const sorted = sortedAnchors(anchors);
  const path = [{ u: -edge, v: sorted[0].v }, ...sorted, { u: 1 + edge, v: sorted[sorted.length - 1].v }]
    .flatMap(({ u, v }) => { const p = plotToView(layout, u, v); return [p.x, p.y]; });

  group.add(new Konva.Line({
    points: path, stroke: PLOT_COLORS.baseline,
    strokeWidth: px(editable ? 1.5 : 1), dash: editable ? undefined : [px(6), px(4)], opacity: editable ? 1 : 0.7,
    listening: false,
  }));
  if (!editable) return;

  const selected = new Set(scene.read.ui.selection);
  for (const anchor of anchors) {
    const { x, y } = plotToView(layout, anchor.u, anchor.v);
    if (!scene.onScreen(x, y, 0, 0, 20)) continue;
    const isSelected = selected.has(anchor.id);
    const size = px(isSelected ? 12 : 10);
    group.add(new Konva.Rect({
      x: x - size / 2, y: y - size / 2, width: size, height: size,
      stroke: isSelected ? PLOT_COLORS.active : PLOT_COLORS.baseline,
      strokeWidth: px(isSelected ? 2.5 : 1.5),
      fill: isSelected ? PLOT_COLORS.selectedFill : 'rgba(255,255,255,0.6)',
      hitStrokeWidth: px(10),
      kind: 'item', itemId: anchor.id,
    }));
  }
}

/** Peaks: a ring with a centre dot, and the wavenumber above it. A selected one gets a drop line to the baseline. */
export function drawPoints(group: Konva.Group, scene: SceneContext, editable: boolean) {
  const layout = scene.layout();
  const px = (n: number) => scene.camera.px(n);
  const { session, settings, ui } = scene.read;
  const xModel = scene.read.models().x;
  const selected = new Set(editable ? ui.selection : []);

  for (const point of session.points) {
    const { x, y } = plotToView(layout, point.u, point.v);
    const isSelected = selected.has(point.id);
    // Off screen (leaving room for its label): skip it. A selected one keeps its drop line.
    if (!isSelected && !scene.onScreen(x, y, 0, 0, 80)) continue;

    const baseV = isSelected && settings.showBaselineInPeaks ? baselineAt(session.baseline, point.u) : null;
    if (baseV !== null) {
      const base = plotToView(layout, point.u, baseV);
      group.add(new Konva.Line({
        points: [x, y, base.x, base.y], stroke: PLOT_COLORS.baseline, strokeWidth: px(1.5), dash: [px(2), px(3)], listening: false,
      }));
    }
    const radius = px(isSelected ? 7 : 6);
    group.add(new Konva.Circle({
      x, y, radius,
      stroke: PLOT_COLORS.point,
      strokeWidth: px(isSelected ? 2.5 : 1.5),
      fill: isSelected ? PLOT_COLORS.selectedFill : 'rgba(255,255,255,0.01)',
      hitStrokeWidth: px(10),
      // Faint markers skip Konva's "perfect draw": with fill, stroke and opacity it paints each
      // shape on a layer-sized buffer canvas and copies it back, which made dragging in Markup crawl.
      ...(editable ? { kind: 'item', itemId: point.id } : { listening: false, opacity: 0.6, perfectDrawEnabled: false }),
    }));
    group.add(new Konva.Circle({ x, y, radius: px(1.2), fill: PLOT_COLORS.point, listening: false }));

    if (settings.showLabels && xModel.ok) {
      const value = xModel.toValue(point.u).toFixed(settings.xDecimals);
      addLabel(group, scene, value, x, y - radius - px(18), 'center', PLOT_COLORS.label);
    }
  }
}

/** The rubber band while selecting with a box. */
export function drawSelectionBox(group: Konva.Group, scene: SceneContext) {
  const gesture = scene.gesture();
  if (gesture?.type !== 'box') return;
  const { start, end } = gesture;
  const px = (n: number) => scene.camera.px(n);
  group.add(new Konva.Rect({
    x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
    width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
    stroke: PLOT_COLORS.frame, strokeWidth: px(1), dash: [px(4), px(3)],
    fill: PLOT_COLORS.boxFill, listening: false,
  }));
}
