// Rulers and guides for the Baseline, Peaks and Markup steps.
//
// These are drawn in screen pixels on their own layer, which doesn't zoom with the image:
// rulers stay pinned to the top and left edges of the canvas, and guides run across the
// whole view. Positions are converted with the same chain as everything else:
//   screen <-> view pixels (camera) <-> plot (u, v) <-> value (axis model)

import Konva from 'konva';
import { ticks as d3Ticks } from 'd3-array';
import { scaleLog } from 'd3-scale';
import { LAYOUT } from '../../config/layout';
import type { AxisFit, AxisModel } from '../../domain/axis';
import type { UV, XY, PlotLayout } from '../../domain/types';
import { MONO_FONT } from '../../render/colors';
import type { ThemeColors } from '../theme';

const RULER = LAYOUT.ruler;
const LABEL_GAP = { x: 10, y: 6 }; // minimum free space between ruler labels, in pixels

/** The canvas, as the rulers see it. `hover` is the pointer in screen pixels, if it is over the canvas. */
export interface RulerView {
  width: number;
  height: number;
  camera: { scale: number; x: number; y: number };
  layout: PlotLayout;
  hover: XY | null;
}

export interface RulerSettings { showGuides: boolean; showRulers: boolean; xDecimals: number; yDecimals: number }

type Mapping = ReturnType<typeof screenMapping>;
type Group = Konva.Layer | Konva.Group;

/** Draw guides, then rulers on top of them. `points` are the selected peaks or anchors. */
export function drawRulersAndGuides(layer: Group, view: RulerView, models: { x: AxisFit; y: AxisFit }, points: readonly UV[], settings: RulerSettings, colors: ThemeColors) {
  const screen = screenMapping(view);

  if (settings.showGuides) {
    for (const point of points) drawCrossLines(layer, view, screen.fromPlot(point), { stroke: colors.accent, opacity: 0.5 });
  }
  const hover = insideView(view) ? view.hover : null;
  if (hover && settings.showGuides) {
    drawCrossLines(layer, view, hover, { stroke: colors.teal, opacity: 0.8, dash: [4, 4] });
  }

  if (!settings.showRulers) return;
  drawRulerBackgrounds(layer, view, colors);
  if (models.x.ok) drawRulerTicks(layer, view, screen, models.x, 'x', colors);
  if (models.y.ok) drawRulerTicks(layer, view, screen, models.y, 'y', colors);

  // Where the selected peaks and the cursor are, marked on the rulers.
  for (const point of points) {
    const { x, y } = screen.fromPlot(point);
    if (x > RULER.left) layer.add(line([x, 0, x, RULER.top], colors.accent, 2));
    if (y > RULER.top) layer.add(line([0, y, RULER.left, y], colors.accent, 2));
  }
  if (hover) {
    const { u, v } = screen.toPlot(hover);
    if (models.x.ok) drawCursorReadout(layer, 'x', hover.x, models.x.toValue(u).toFixed(settings.xDecimals), colors);
    if (models.y.ok) drawCursorReadout(layer, 'y', hover.y, models.y.toValue(v).toFixed(settings.yDecimals), colors);
  }
  // The square where the rulers meet.
  layer.add(new Konva.Rect({ width: RULER.left, height: RULER.top, fill: colors.panel }));
}

/** Conversions between screen pixels and plot coordinates for the current camera. */
function screenMapping({ camera, layout }: RulerView) {
  const { plot } = layout;
  return {
    fromPlot: ({ u, v }: UV): XY => ({
      x: camera.x + (plot.x + u * plot.w) * camera.scale,
      y: camera.y + (plot.y + (1 - v) * plot.h) * camera.scale,
    }),
    toPlot: ({ x, y }: XY): UV => ({
      u: ((x - camera.x) / camera.scale - plot.x) / plot.w,
      v: 1 - ((y - camera.y) / camera.scale - plot.y) / plot.h,
    }),
  };
}

const insideView = ({ hover, width, height }: RulerView) =>
  !!hover && hover.x > RULER.left && hover.y > RULER.top && hover.x < width && hover.y < height;

function drawCrossLines(layer: Group, { width, height }: RulerView, { x, y }: XY, style: Konva.LineConfig) {
  layer.add(new Konva.Line({ points: [x, 0, x, height], strokeWidth: 1, ...style }));
  layer.add(new Konva.Line({ points: [0, y, width, y], strokeWidth: 1, ...style }));
}

function drawRulerBackgrounds(layer: Group, { width, height }: RulerView, colors: ThemeColors) {
  layer.add(new Konva.Rect({ x: 0, y: 0, width, height: RULER.top, fill: colors.panel }));
  layer.add(new Konva.Rect({ x: 0, y: 0, width: RULER.left, height, fill: colors.panel }));
  layer.add(line([0, RULER.top - 0.5, width, RULER.top - 0.5], colors.line));
  layer.add(line([RULER.left - 0.5, 0, RULER.left - 0.5, height], colors.line));
}

/** Tick marks and labels along one ruler, in the axis' own units. */
function drawRulerTicks(layer: Group, view: RulerView, screen: Mapping, model: AxisModel, axis: 'x' | 'y', colors: ThemeColors) {
  const horizontal = axis === 'x';
  const start = horizontal ? RULER.left : RULER.top;
  const end = horizontal ? view.width : view.height;
  const plotAt = (pixel: number) => screen.toPlot(horizontal ? { x: pixel, y: 0 } : { x: 0, y: pixel });
  const pixelOf = (value: number) => {
    const pos = model.toPos(value);
    const point = screen.fromPlot(horizontal ? { u: pos, v: 0 } : { u: 0, v: pos });
    return horizontal ? point.x : point.y;
  };
  const valueAt = (pixel: number) => model.toValue(horizontal ? plotAt(pixel).u : plotAt(pixel).v);

  const ticks = niceTicks(model, valueAt(start), valueAt(end), (end - start) / (horizontal ? 90 : 50), pixelOf)
    .map((value) => ({ value, pixel: pixelOf(value) }))
    .filter((tick) => tick.pixel >= start && tick.pixel <= end)
    .sort((a, b) => a.pixel - b.pixel);

  let freeFrom = -Infinity; // labels are skipped where they would overlap the previous one
  for (const { value, pixel } of ticks) {
    const label = String(Number(value.toPrecision(10)));
    if (horizontal) {
      layer.add(line([pixel, RULER.top - 6, pixel, RULER.top], colors.muted));
      const text = rulerText(label, colors.ink);
      const left = pixel - text.width() / 2;
      if (left < freeFrom || left < RULER.left) continue;
      text.position({ x: left, y: 5 });
      layer.add(text);
      freeFrom = left + text.width() + LABEL_GAP.x;
    } else {
      layer.add(line([RULER.left - 6, pixel, RULER.left, pixel], colors.muted));
      const text = rulerText(label, colors.ink);
      const top = pixel - 6;
      if (top < freeFrom || top < RULER.top) continue;
      text.position({ x: RULER.left - 9 - text.width(), y: top });
      layer.add(text);
      freeFrom = top + 12 + LABEL_GAP.y;
    }
  }
}

/**
 * Round tick values between a and b. Log axes get 1-2-5 style decade ticks. A piecewise
 * axis gets ticks chosen separately on each side of its break, because the scale differs.
 */
function niceTicks(model: AxisModel, a: number, b: number, count: number, pixelOf: (value: number) => number): number[] {
  const [low, high] = a < b ? [a, b] : [b, a];
  if (model.kind === 'log' && low > 0) return scaleLog().domain([low, high]).ticks(count);
  const breakValue = model.breakValue;
  if (model.kind === 'piecewise' && breakValue !== undefined && breakValue > low && breakValue < high) {
    const span = Math.abs(pixelOf(low) - pixelOf(high));
    const share = (from: number, to: number) => Math.max(1, (count * Math.abs(pixelOf(from) - pixelOf(to))) / span);
    return [
      ...d3Ticks(low, breakValue, share(low, breakValue)),
      ...d3Ticks(breakValue, high, share(breakValue, high)),
    ];
  }
  return d3Ticks(low, high, Math.max(2, count));
}

function drawCursorReadout(layer: Group, axis: 'x' | 'y', pixel: number, label: string, colors: ThemeColors) {
  const text = rulerText(label, colors.panel);
  const padding = 4;
  const box = axis === 'x'
    ? { x: pixel - text.width() / 2 - padding, y: 3, width: text.width() + padding * 2, height: RULER.top - 6 }
    : { x: 2, y: pixel - 9, width: RULER.left - 4, height: 18 };
  layer.add(new Konva.Rect({ ...box, fill: colors.teal, cornerRadius: 3 }));
  text.position(axis === 'x'
    ? { x: box.x + padding, y: 6 }
    : { x: box.x + (box.width - text.width()) / 2, y: pixel - 6 });
  layer.add(text);
}

const rulerText = (text: string, fill: string) => new Konva.Text({ text, fontSize: 11, fontFamily: MONO_FONT, fill });
const line = (points: number[], stroke: string, strokeWidth = 1) => new Konva.Line({ points, stroke, strokeWidth });
