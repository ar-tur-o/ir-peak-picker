// Frame step: the quadrilateral the user drags onto the plot's corners.

import Konva from 'konva';
import { CORNER_KEYS, type CornerKey } from '../../domain/types';
import { PLOT_COLORS } from '../../render/colors';
import type { SceneContext } from './context';
import { addHandle, addLabel } from './shapes';

const CORNER_LABELS: Record<CornerKey, string> = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' };

export function drawFrame(group: Konva.Group, scene: SceneContext) {
  const corners = scene.read.session.corners;
  if (!corners) return;
  const px = (n: number) => scene.camera.px(n);
  group.add(new Konva.Line({
    points: CORNER_KEYS.flatMap((key) => [corners[key].x, corners[key].y]),
    closed: true, stroke: PLOT_COLORS.frame, strokeWidth: px(1.5), listening: false,
  }));
  for (const key of CORNER_KEYS) {
    const { x, y } = corners[key];
    const left = key.endsWith('l');
    addHandle(group, scene, x, y, scene.read.ui.activeCorner === key, { kind: 'corner', key });
    addLabel(group, scene, CORNER_LABELS[key], x + px(left ? -10 : 10), y + px(key.startsWith('t') ? -22 : 10), left ? 'right' : 'left', PLOT_COLORS.frame);
  }
}
