// The drawing surface, built on Konva.
//
// The canvas owns no data. It reads the shared state, draws it, and turns mouse input
// into calls on `actions` or direct edits of the state. The app calls render() whenever
// the state changes, and render() simply redraws the overlay from scratch.
//
// Mouse controls
//   Left button     select, drag handles / ticks / peaks, or drag a box on empty space
//   Right button    add a peak (Peaks step) or a baseline anchor (Baseline step)
//   Middle button   pan (or hold Space and drag with the left button)
//   Wheel           zoom around the pointer
//
// Layers, bottom to top:
//   imageLayer   the scan or the straightened plot        (zooms and pans)
//   overlay      handles, ticks and peaks                  (zooms and pans)
//   screenLayer  rulers and guides                         (fixed to the screen)

import { plotToView, viewToPlot } from './geometry.js';
import { usesMiddleTick } from './axis.js';
import { drawRulersAndGuides, RULER } from './rulers.js';
import { baselineAt } from './baseline.js';

const { Konva } = window;

const COLORS = {
  frame: '#0b7285',
  tick: '#0b7285',
  active: '#e8590c',
  point: '#e8590c',
  baseline: '#0b7285',
  label: '#7a2b04',
  halo: 'rgba(255,255,255,0.85)',
};
const CORNER_LABELS = { tl: 'Top left', tr: 'Top right', br: 'Bottom right', bl: 'Bottom left' };
const CLICK_TOLERANCE = 3; // screen pixels a click may wander before it counts as a drag

export class PlotCanvas {
  constructor(container, { session, ui, settings, getModels, actions, loupe }) {
    Object.assign(this, { container, session, ui, settings, getModels, actions, loupe });

    this.stage = new Konva.Stage({ container, width: container.clientWidth, height: container.clientHeight });
    this.imageLayer = new Konva.Layer({ listening: false });
    this.overlay = new Konva.Layer();
    this.screenLayer = new Konva.Layer({ listening: false });
    this.stage.add(this.imageLayer, this.overlay, this.screenLayer);

    this.mode = 'import';     // 'frame' draws the scan; 'xaxis', 'yaxis', 'baseline' and 'peaks' the straightened plot
    this.hover = null;        // pointer position in screen pixels, while over the canvas
    this.background = null;   // { image, layout } – layout is null for the raw scan
    this.drag = null;         // what the current mouse drag is doing
    this.spaceHeld = false;

    this.stage.on('pointerdown', (event) => this.onPointerDown(event));
    this.stage.on('wheel', (event) => this.onWheel(event));
    this.stage.on('pointermove', () => { this.hover = this.stage.getPointerPosition(); this.renderScreen(); });
    this.stage.on('pointerleave', () => { this.hover = null; this.renderScreen(); });
    window.addEventListener('pointermove', (event) => this.onPointerMove(event));
    window.addEventListener('pointerup', (event) => this.onPointerUp(event));
    container.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', (event) => { if (event.code === 'Space' && !isTyping(event)) this.setSpace(true, event); });
    window.addEventListener('keyup', (event) => { if (event.code === 'Space') this.setSpace(false, event); });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  // -------------------------------------------------------------------------
  // What to show

  /** Show an image (the scan or the straightened plot) and fit it to the view. */
  show(mode, image, layout = null) {
    this.mode = mode;
    this.container.style.cursor = this.editsItems(mode) ? 'crosshair' : '';
    this.background = image ? { image, layout } : null;
    this.imageLayer.destroyChildren();
    if (image) this.imageLayer.add(new Konva.Image({ image }));
    this.fit();
  }

  /** Zoom so the whole image fits with a little room around it. */
  fit() {
    if (!this.background) return this.render();
    const { width, height } = this.imageSize();
    // Leave room for the rulers, when they are showing.
    const rulers = this.rulersVisible();
    const left = 16 + (rulers ? RULER.left : 0);
    const top = 16 + (rulers ? RULER.top : 0);
    const room = { width: this.stage.width() - left - 16, height: this.stage.height() - top - 16 };
    const scale = Math.min(room.width / width, room.height / height);
    this.setCamera(scale, left + (room.width - width * scale) / 2, top + (room.height - height * scale) / 2);
  }

  resize() {
    this.stage.size({ width: this.container.clientWidth, height: this.container.clientHeight });
    this.fit();
  }

  setCamera(scale, x, y) {
    for (const layer of [this.imageLayer, this.overlay]) {
      layer.scale({ x: scale, y: scale });
      layer.position({ x, y });
    }
    this.render();
  }

  get scale() {
    return this.overlay.scaleX();
  }

  /** Convert a size in screen pixels to image pixels, so markers look the same at any zoom. */
  px(screenPixels) {
    return screenPixels / this.scale;
  }

  imageSize() {
    const { image } = this.background;
    return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height };
  }

  /** The pointer position in image (or view) pixels. */
  pointer(event) {
    if (event) this.stage.setPointersPositions(event);
    return this.overlay.getRelativePointerPosition();
  }

  // -------------------------------------------------------------------------
  // Drawing

  render() {
    this.overlay.destroyChildren();
    if (this.background) {
      if (this.mode === 'frame' && this.session.corners) this.drawFrame();
      if (this.mode === 'xaxis') this.drawTicks('x');
      if (this.mode === 'yaxis') this.drawTicks('y');
      if (this.mode === 'baseline') this.drawBaseline({ editable: true });
      if (this.mode === 'peaks') {
        if (this.settings.showBaselineInPeaks) this.drawBaseline({ editable: false });
        this.drawPoints();
      }
    }
    if (this.drag?.type === 'box') this.drawBox();
    this.overlay.batchDraw();
    this.renderScreen();
  }

  /** The steps where items are added, selected and dragged: peaks, or baseline anchors. */
  editsItems(mode = this.mode) {
    return mode === 'peaks' || mode === 'baseline';
  }

  /** The items being edited in the current step. */
  items() {
    return this.mode === 'baseline' ? (this.session.baseline ?? []) : this.session.points;
  }

  rulersVisible() {
    return this.editsItems() && this.settings.showRulers;
  }

  /** Rulers and guides. Redrawn on its own as the pointer moves, which is cheap. */
  renderScreen() {
    this.screenLayer.destroyChildren();
    if (this.editsItems() && this.background) {
      const selected = new Set(this.ui.selection);
      const view = {
        width: this.stage.width(),
        height: this.stage.height(),
        camera: { scale: this.scale, ...this.overlay.position() },
        layout: this.background.layout,
        hover: this.drag?.type === 'pan' ? null : this.hover,
      };
      const points = this.items().filter((item) => selected.has(item.id));
      drawRulersAndGuides(this.screenLayer, view, this.getModels(), points, this.settings, themeColors(this.container));
    }
    this.screenLayer.batchDraw();
  }

  drawFrame() {
    const corners = this.session.corners;
    const keys = ['tl', 'tr', 'br', 'bl'];
    this.overlay.add(new Konva.Line({
      points: keys.flatMap((key) => [corners[key].x, corners[key].y]),
      closed: true,
      stroke: COLORS.frame,
      strokeWidth: this.px(1.5),
      listening: false,
    }));
    for (const key of keys) {
      const { x, y } = corners[key];
      const active = this.drag?.type === 'corner' && this.drag.key === key;
      this.addHandle(x, y, active, { kind: 'corner', key });
      this.addLabel(CORNER_LABELS[key], x + this.px(key.endsWith('l') ? -10 : 10), y + this.px(key.startsWith('t') ? -22 : 10),
        key.endsWith('l') ? 'right' : 'left', COLORS.frame);
    }
  }

  drawTicks(axis) {
    const { layout } = this.background;
    const { plot } = layout;

    // The plot frame, for reference.
    this.overlay.add(new Konva.Rect({
      x: plot.x, y: plot.y, width: plot.w, height: plot.h,
      stroke: COLORS.frame, strokeWidth: this.px(1), dash: [this.px(4), this.px(4)], opacity: 0.6, listening: false,
    }));

    const { scale, ticks } = this.session.axes[axis];
    ticks.forEach((tick, index) => {
      if (index === 1 && !usesMiddleTick(scale, this.settings.checkTick)) return; // middle tick not in use
      const active = this.ui.activeTick?.axis === axis && this.ui.activeTick.index === index;
      const color = active ? COLORS.active : COLORS.tick;
      const info = { kind: 'tick', axis, index };
      const isBreak = scale === 'piecewise' && index === 1;
      const text = tick.value !== null && tick.value !== '' ? String(tick.value)
        : isBreak ? 'Break' : index === 1 ? 'Check' : `Tick ${index + 1}`;

      if (axis === 'x') {
        const x = plot.x + tick.pos * plot.w;
        this.addGuide([x, 0, x, layout.height], color, info);
        this.addHandle(x, plot.y + plot.h, active, info, color);
        this.addLabel(text, x, plot.y - this.px(22), 'center', color);
      } else {
        const y = plot.y + (1 - tick.pos) * plot.h;
        this.addGuide([0, y, layout.width, y], color, info);
        this.addHandle(plot.x, y, active, info, color);
        this.addLabel(text, plot.x + plot.w + this.px(8), y - this.px(7), 'left', color);
      }
    });
  }

  /**
   * The baseline: a line through its anchors, flat beyond the outer ones, across the
   * whole straightened image. Editable in the Baseline step; a dashed reference in Peaks.
   */
  drawBaseline({ editable }) {
    const anchors = this.session.baseline;
    if (!anchors?.length) return;
    const { layout } = this.background;
    const edge = this.settings.marginPercent / 100;
    const sorted = [...anchors].sort((a, b) => a.u - b.u);
    const path = [{ u: -edge, v: sorted[0].v }, ...sorted, { u: 1 + edge, v: sorted.at(-1).v }]
      .flatMap(({ u, v }) => { const p = plotToView(layout, u, v); return [p.x, p.y]; });

    this.overlay.add(new Konva.Line({
      points: path,
      stroke: COLORS.baseline,
      strokeWidth: this.px(editable ? 1.5 : 1),
      dash: editable ? null : [this.px(6), this.px(4)],
      opacity: editable ? 1 : 0.7,
      listening: false,
    }));
    if (!editable) return;

    const selected = new Set(this.ui.selection);
    for (const anchor of anchors) {
      const { x, y } = plotToView(layout, anchor.u, anchor.v);
      const size = this.px(selected.has(anchor.id) ? 12 : 10);
      this.overlay.add(new Konva.Rect({
        x: x - size / 2, y: y - size / 2, width: size, height: size,
        stroke: selected.has(anchor.id) ? COLORS.active : COLORS.baseline,
        strokeWidth: this.px(selected.has(anchor.id) ? 2.5 : 1.5),
        fill: selected.has(anchor.id) ? 'rgba(232,89,12,0.25)' : 'rgba(255,255,255,0.6)',
        hitStrokeWidth: this.px(10),
        kind: 'item',
        itemId: anchor.id,
      }));
    }
  }

  drawPoints() {
    const { layout } = this.background;
    const models = this.getModels();
    const selected = new Set(this.ui.selection);

    for (const point of this.session.points) {
      const { x, y } = plotToView(layout, point.u, point.v);
      const isSelected = selected.has(point.id);

      // A selected peak gets a drop line to the baseline: the height intensity is measured from.
      const baseV = isSelected && this.settings.showBaselineInPeaks ? baselineAt(this.session.baseline, point.u) : null;
      if (baseV !== null) {
        const base = plotToView(layout, point.u, baseV);
        this.overlay.add(new Konva.Line({
          points: [x, y, base.x, base.y], stroke: COLORS.baseline, strokeWidth: this.px(1.5), dash: [this.px(2), this.px(3)], listening: false,
        }));
      }
      const radius = this.px(isSelected ? 7 : 6);

      this.overlay.add(new Konva.Circle({
        x, y, radius,
        stroke: COLORS.point,
        strokeWidth: this.px(isSelected ? 2.5 : 1.5),
        fill: isSelected ? 'rgba(232,89,12,0.25)' : 'rgba(255,255,255,0.01)',
        hitStrokeWidth: this.px(10),
        kind: 'item',
        itemId: point.id,
      }));
      // A centre dot marks the exact position under the ring.
      this.overlay.add(new Konva.Circle({ x, y, radius: this.px(1.2), fill: COLORS.point, listening: false }));

      if (this.settings.showLabels && models.x.ok) {
        const value = models.x.toValue(point.u).toFixed(this.settings.xDecimals);
        this.addLabel(value, x, y - radius - this.px(18), 'center', COLORS.label);
      }
    }
  }

  drawBox() {
    const { start, end } = this.drag;
    this.overlay.add(new Konva.Rect({
      x: Math.min(start.x, end.x), y: Math.min(start.y, end.y),
      width: Math.abs(end.x - start.x), height: Math.abs(end.y - start.y),
      stroke: COLORS.frame, strokeWidth: this.px(1), dash: [this.px(4), this.px(3)],
      fill: 'rgba(11,114,133,0.08)', listening: false,
    }));
  }

  addHandle(x, y, active, info, color = COLORS.frame) {
    this.overlay.add(new Konva.Circle({
      x, y, radius: this.px(8),
      stroke: active ? COLORS.active : color, strokeWidth: this.px(2),
      fill: 'rgba(255,255,255,0.35)', hitStrokeWidth: this.px(12),
      ...info,
    }));
    // Crosshair inside the handle, for exact placement.
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      this.overlay.add(new Konva.Line({
        points: [x - dx * this.px(5), y - dy * this.px(5), x + dx * this.px(5), y + dy * this.px(5)],
        stroke: active ? COLORS.active : color, strokeWidth: this.px(1), listening: false,
      }));
    }
  }

  addGuide(points, color, info) {
    this.overlay.add(new Konva.Line({ points, stroke: color, strokeWidth: this.px(1), hitStrokeWidth: this.px(10), ...info }));
  }

  addLabel(text, x, y, align, color) {
    const label = new Konva.Text({
      text, x, y,
      fontSize: this.px(12), fontFamily: 'IBM Plex Mono, ui-monospace, monospace',
      fill: color, stroke: COLORS.halo, strokeWidth: this.px(3), fillAfterStrokeEnabled: true,
      listening: false,
    });
    if (align === 'center') label.offsetX(label.width() / 2);
    if (align === 'right') label.offsetX(label.width());
    this.overlay.add(label);
  }

  // -------------------------------------------------------------------------
  // Mouse input

  onPointerDown(event) {
    if (!this.background) return;
    const evt = event.evt;
    const target = event.target;
    const kind = target.getAttr('kind');
    const at = this.pointer(evt);
    const additive = evt.shiftKey || evt.ctrlKey || evt.metaKey;

    if (evt.button === 1 || (evt.button === 0 && this.spaceHeld)) {
      evt.preventDefault();
      this.drag = { type: 'pan', startClient: { x: evt.clientX, y: evt.clientY }, startPosition: this.overlay.position() };
      return;
    }

    if (evt.button === 2) {
      if (this.editsItems()) this.actions.addItem(viewToPlot(this.background.layout, at.x, at.y));
      return;
    }
    if (evt.button !== 0) return;

    if (kind === 'corner') {
      this.drag = { type: 'corner', key: target.getAttr('key') };
      this.ui.dragging = true;
    } else if (kind === 'tick') {
      const tick = { axis: target.getAttr('axis'), index: target.getAttr('index') };
      this.ui.activeTick = tick;
      this.drag = { type: 'tick', ...tick };
      this.ui.dragging = true;
    } else if (kind === 'item') {
      const id = target.getAttr('itemId');
      if (additive) {
        this.actions.toggleSelected(id);
        if (!this.ui.selection.includes(id)) return;
      } else if (!this.ui.selection.includes(id)) {
        this.actions.select([id]);
      }
      this.drag = { type: 'items', start: at, startClient: { x: evt.clientX, y: evt.clientY }, origins: this.selectedOrigins(), moved: false };
      this.ui.dragging = true;
    } else if (this.editsItems()) {
      this.drag = { type: 'box', start: at, end: at, startClient: { x: evt.clientX, y: evt.clientY }, additive };
    }
    this.render();
  }

  onPointerMove(event) {
    if (!this.drag) return;
    const at = this.pointer(event);
    this.hover = this.stage.getPointerPosition();
    const drag = this.drag;

    if (drag.type === 'pan') {
      const x = drag.startPosition.x + event.clientX - drag.startClient.x;
      const y = drag.startPosition.y + event.clientY - drag.startClient.y;
      return this.setCamera(this.scale, x, y);
    }

    if (drag.type === 'corner') {
      const { width, height } = this.imageSize();
      this.session.corners[drag.key] = { x: clamp(at.x, 0, width), y: clamp(at.y, 0, height) };
      this.showLoupe(at, event);
    }

    if (drag.type === 'tick') {
      const { u, v } = viewToPlot(this.background.layout, at.x, at.y);
      const limit = this.settings.marginPercent / 100;
      const pos = drag.axis === 'x' ? u : v;
      this.session.axes[drag.axis].ticks[drag.index].pos = clamp(pos, -limit, 1 + limit);
      this.showLoupe(at, event);
    }

    if (drag.type === 'items') {
      if (!drag.moved && !movedPastTolerance(drag.startClient, event)) return;
      drag.moved = true;
      const { plot } = this.background.layout;
      const du = (at.x - drag.start.x) / plot.w;
      const dv = -(at.y - drag.start.y) / plot.h;
      for (const item of this.items()) {
        const origin = drag.origins.get(item.id);
        if (origin) {
          item.u = origin.u + du;
          item.v = origin.v + dv;
        }
      }
    }

    if (drag.type === 'box') drag.end = at;
    this.render();
  }

  onPointerUp(event) {
    const drag = this.drag;
    if (!drag) return;
    this.drag = null;
    this.hideLoupe();
    if (this.ui.dragging) {
      this.ui.dragging = false;
      this.actions.dragEnded();
    }

    if (drag.type === 'box') {
      const isClick = !movedPastTolerance(drag.startClient, event);
      const inside = isClick ? [] : this.itemsInBox(drag.start, drag.end);
      if (drag.additive) this.actions.select([...new Set([...this.ui.selection, ...inside])]);
      else this.actions.select(inside);
    }
    this.render();
  }

  onWheel(event) {
    event.evt.preventDefault();
    if (!this.background) return;
    const pointer = this.stage.getPointerPosition();
    const oldScale = this.scale;
    const newScale = clamp(oldScale * (event.evt.deltaY < 0 ? 1.15 : 1 / 1.15), 0.02, 40);
    const position = this.overlay.position();
    // Keep the image point under the pointer fixed while zooming.
    const anchor = { x: (pointer.x - position.x) / oldScale, y: (pointer.y - position.y) / oldScale };
    this.setCamera(newScale, pointer.x - anchor.x * newScale, pointer.y - anchor.y * newScale);
  }

  setSpace(held, event) {
    if (this.spaceHeld === held) return;
    this.spaceHeld = held;
    this.container.style.cursor = held ? 'grab' : '';
    if (held) event.preventDefault();
  }

  selectedOrigins() {
    const selected = new Set(this.ui.selection);
    return new Map(this.items().filter((item) => selected.has(item.id)).map((item) => [item.id, { u: item.u, v: item.v }]));
  }

  itemsInBox(a, b) {
    const { layout } = this.background;
    const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    return this.items()
      .filter((item) => {
        const { x, y } = plotToView(layout, item.u, item.v);
        return x >= left && x <= right && y >= top && y <= bottom;
      })
      .map((item) => item.id);
  }

  // -------------------------------------------------------------------------
  // Loupe: a magnified view of the spot under a handle while it is dragged.

  showLoupe(at, event) {
    const canvas = this.loupe;
    if (!canvas) return;
    const size = canvas.width;
    const zoom = 4;
    const half = size / zoom / 2;
    const context = canvas.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(this.background.image, at.x - half, at.y - half, half * 2, half * 2, 0, 0, size, size);
    context.strokeStyle = COLORS.active;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(size / 2, 0); context.lineTo(size / 2, size);
    context.moveTo(0, size / 2); context.lineTo(size, size / 2);
    context.stroke();

    // Sit in the top corner away from the pointer.
    const bounds = this.container.getBoundingClientRect();
    const pointerOnRight = event.clientX - bounds.left > bounds.width / 2;
    canvas.style.left = pointerOnRight ? '12px' : '';
    canvas.style.right = pointerOnRight ? '' : '12px';
    canvas.hidden = false;
  }

  hideLoupe() {
    if (this.loupe) this.loupe.hidden = true;
  }
}

/**
 * Canvas drawing needs real colours, but the page's colours are CSS variables that change
 * with the theme. Resolve them by letting the browser apply each one to a hidden element.
 */
function themeColors(container) {
  const probe = document.createElement('span');
  probe.hidden = true;
  container.append(probe);
  const resolve = (name) => {
    probe.style.color = `var(${name})`;
    return getComputedStyle(probe).color;
  };
  const colors = Object.fromEntries(['panel', 'ink', 'muted', 'line', 'teal', 'accent'].map((name) => [name, resolve(`--${name}`)]));
  probe.remove();
  return colors;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const movedPastTolerance = (startClient, event) =>
  Math.hypot(event.clientX - startClient.x, event.clientY - startClient.y) > CLICK_TOLERANCE;

const isTyping = (event) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName);
