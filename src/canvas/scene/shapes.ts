// Small shapes the scene parts share: handles, guide lines and labels, sized in screen pixels.

import Konva from 'konva';
import { MONO_FONT, PLOT_COLORS } from '../../render/colors';
import type { SceneContext } from './context';

/** What a shape is, for the hit test: the attributes input/gestures.ts reads back. */
export type HitInfo =
  | { kind: 'corner'; key: string }
  | { kind: 'tick'; axis: 'x' | 'y'; index: number }
  | { kind: 'item'; itemId: number }
  | { kind: 'resize'; corner: string; itemId: number }
  | { kind: 'crop'; edge: string; itemId: number };

/** A round handle with a crosshair inside, for exact placement. */
export function addHandle(group: Konva.Group, scene: SceneContext, x: number, y: number, active: boolean, info: HitInfo, color: string = PLOT_COLORS.frame) {
  const px = (n: number) => scene.camera.px(n);
  const stroke = active ? PLOT_COLORS.active : color;
  group.add(new Konva.Circle({
    x, y, radius: px(8), stroke, strokeWidth: px(2),
    fill: 'rgba(255,255,255,0.35)', hitStrokeWidth: px(12),
    ...info,
  }));
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    group.add(new Konva.Line({
      points: [x - dx * px(5), y - dy * px(5), x + dx * px(5), y + dy * px(5)],
      stroke, strokeWidth: px(1), listening: false,
    }));
  }
}

export function addGuide(group: Konva.Group, scene: SceneContext, points: number[], color: string, info: HitInfo) {
  const px = (n: number) => scene.camera.px(n);
  group.add(new Konva.Line({ points, stroke: color, strokeWidth: px(1), hitStrokeWidth: px(10), ...info }));
}

export function addLabel(group: Konva.Group, scene: SceneContext, text: string, x: number, y: number, align: 'left' | 'center' | 'right', color: string) {
  const px = (n: number) => scene.camera.px(n);
  const label = new Konva.Text({
    text, x, y,
    fontSize: px(12), fontFamily: MONO_FONT,
    fill: color, stroke: PLOT_COLORS.halo, strokeWidth: px(3), fillAfterStrokeEnabled: true,
    listening: false,
  });
  if (align === 'center') label.offsetX(label.width() / 2);
  if (align === 'right') label.offsetX(label.width());
  group.add(label);
}
