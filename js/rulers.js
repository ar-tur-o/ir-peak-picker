// Rulers and guides for the Peaks step.
//
// These are drawn in screen pixels on their own layer, which doesn't zoom with the image:
// rulers stay pinned to the top and left edges of the canvas, and guides run across the
// whole view. Positions are converted with the same chain as everything else:
//   screen <-> view pixels (camera) <-> plot (u, v) <-> value (axis model)

const { Konva, d3 } = window;

export const RULER = { top: 24, left: 48 };
const MONO = 'IBM Plex Mono, ui-monospace, monospace';
const LABEL_GAP = { x: 10, y: 6 }; // minimum free space between ruler labels, in pixels

/**
 * Draw guides, then rulers on top of them.
 * `view` describes the canvas: { width, height, camera: { scale, x, y }, layout, hover }.
 * `points` are the selected peaks as { u, v }.
 */
export function drawRulersAndGuides(layer, view, models, points, settings, colors) {
  const screen = screenMapping(view);

  if (settings.showSelectionGuides) {
    for (const point of points) drawCrossLines(layer, view, screen.fromPlot(point), { stroke: colors.accent, opacity: 0.5 });
  }
  const hover = insideView(view) ? view.hover : null;
  if (hover && settings.showCursorGuides) {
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
function screenMapping({ camera, layout }) {
  const { plot } = layout;
  return {
    fromPlot: ({ u, v }) => ({
      x: camera.x + (plot.x + u * plot.w) * camera.scale,
      y: camera.y + (plot.y + (1 - v) * plot.h) * camera.scale,
    }),
    toPlot: ({ x, y }) => ({
      u: ((x - camera.x) / camera.scale - plot.x) / plot.w,
      v: 1 - ((y - camera.y) / camera.scale - plot.y) / plot.h,
    }),
  };
}

const insideView = ({ hover, width, height }) =>
  hover && hover.x > RULER.left && hover.y > RULER.top && hover.x < width && hover.y < height;

function drawCrossLines(layer, { width, height }, { x, y }, style) {
  layer.add(new Konva.Line({ points: [x, 0, x, height], strokeWidth: 1, ...style }));
  layer.add(new Konva.Line({ points: [0, y, width, y], strokeWidth: 1, ...style }));
}

function drawRulerBackgrounds(layer, { width, height }, colors) {
  layer.add(new Konva.Rect({ x: 0, y: 0, width, height: RULER.top, fill: colors.panel }));
  layer.add(new Konva.Rect({ x: 0, y: 0, width: RULER.left, height, fill: colors.panel }));
  layer.add(line([0, RULER.top - 0.5, width, RULER.top - 0.5], colors.line));
  layer.add(line([RULER.left - 0.5, 0, RULER.left - 0.5, height], colors.line));
}

/** Tick marks and labels along one ruler, in the axis' own units. */
function drawRulerTicks(layer, view, screen, model, axis, colors) {
  const horizontal = axis === 'x';
  const start = horizontal ? RULER.left : RULER.top;
  const end = horizontal ? view.width : view.height;
  const plotAt = (pixel) => screen.toPlot(horizontal ? { x: pixel, y: 0 } : { x: 0, y: pixel });
  const pixelOf = (value) => {
    const pos = model.toPos(value);
    const point = screen.fromPlot(horizontal ? { u: pos, v: 0 } : { u: 0, v: pos });
    return horizontal ? point.x : point.y;
  };
  const valueAt = (pixel) => model.toValue(horizontal ? plotAt(pixel).u : plotAt(pixel).v);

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
function niceTicks(model, a, b, count, pixelOf) {
  const [low, high] = a < b ? [a, b] : [b, a];
  if (model.kind === 'log' && low > 0) return d3.scaleLog().domain([low, high]).ticks(count);
  if (model.kind === 'piecewise' && model.breakValue > low && model.breakValue < high) {
    const span = Math.abs(pixelOf(low) - pixelOf(high));
    const share = (from, to) => Math.max(1, (count * Math.abs(pixelOf(from) - pixelOf(to))) / span);
    return [
      ...d3.ticks(low, model.breakValue, share(low, model.breakValue)),
      ...d3.ticks(model.breakValue, high, share(model.breakValue, high)),
    ];
  }
  return d3.ticks(low, high, Math.max(2, count));
}

function drawCursorReadout(layer, axis, pixel, label, colors) {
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

const rulerText = (text, fill) => new Konva.Text({ text, fontSize: 11, fontFamily: MONO, fill });
const line = (points, stroke, strokeWidth = 1) => new Konva.Line({ points, stroke, strokeWidth });
