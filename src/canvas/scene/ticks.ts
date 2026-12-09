// X axis and Y axis steps: the three calibration ticks, as lines across the plot.

import Konva from 'konva';
import { usesMiddleTick } from '../../domain/axis';
import type { AxisId } from '../../domain/types';
import { PLOT_COLORS } from '../../render/colors';
import type { SceneContext } from './context';
import { addGuide, addHandle, addLabel } from './shapes';

export function drawTicks(group: Konva.Group, scene: SceneContext, axis: AxisId) {
  const layout = scene.layout();
  const { plot } = layout;
  const px = (n: number) => scene.camera.px(n);
  const { session, settings, ui } = scene.read;

  // The plot frame, for reference.
  group.add(new Konva.Rect({
    x: plot.x, y: plot.y, width: plot.w, height: plot.h,
    stroke: PLOT_COLORS.frame, strokeWidth: px(1), dash: [px(4), px(4)], opacity: 0.6, listening: false,
  }));

  const { scale, ticks } = session.axes[axis];
  ticks.forEach((tick, index) => {
    if (index === 1 && !usesMiddleTick(scale, settings.checkTick)) return; // middle tick not in use
    const active = ui.activeTick?.axis === axis && ui.activeTick.index === index;
    const color = active ? PLOT_COLORS.active : PLOT_COLORS.tick;
    const info = { kind: 'tick', axis, index } as const;
    const isBreak = scale === 'piecewise' && index === 1;
    const text = tick.value !== null && tick.value !== '' ? String(tick.value)
      : isBreak ? 'Break' : index === 1 ? 'Check' : `Tick ${index + 1}`;

    if (axis === 'x') {
      const x = plot.x + tick.pos * plot.w;
      addGuide(group, scene, [x, 0, x, layout.height], color, info);
      addHandle(group, scene, x, plot.y + plot.h, active, info, color);
      addLabel(group, scene, text, x, plot.y - px(22), 'center', color);
    } else {
      const y = plot.y + (1 - tick.pos) * plot.h;
      addGuide(group, scene, [0, y, layout.width, y], color, info);
      addHandle(group, scene, plot.x, y, active, info, color);
      addLabel(group, scene, text, plot.x + plot.w + px(8), y - px(7), 'left', color);
    }
  });
}
