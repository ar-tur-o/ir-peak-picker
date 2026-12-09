// The drawing surface, built on Konva.
//
// The canvas owns no data. It reads the shared state, draws it, and turns mouse input
// into calls on `actions` or direct edits of the state. The app calls render() whenever
// the state changes, and render() simply redraws the overlay from scratch.
//
// Controls (laid out for trackpads as much as mice)
//   Click                    select; Shift/Ctrl+click adds to the selection
//   Drag                     move a handle, tick or the selected items; on empty space, select with a box
//   Double-click             add a peak (on a peak: suggest assignments), a baseline anchor, or text (Markup)
//   T                        add text at the pointer (Markup)
//   Drag a corner handle     resize the selected markup item
//   G                        grab: the selection follows the pointer; click or Enter drops, Esc cancels
//   Scroll / two fingers     pan (Shift+scroll pans sideways)
//   Pinch / Ctrl+scroll      zoom around the pointer; also + and -, and 0 to fit
//   Space+drag, middle drag  pan
//
// Layers, bottom to top:
//   imageLayer   the scan or the straightened plot        (zooms and pans)
//   overlay      handles, ticks and peaks                  (zooms and pans)
//   screenLayer  rulers and guides                         (fixed to the screen)

import { plotToView, viewToPlot } from './geometry.js';
import { usesMiddleTick } from './axis.js';
import { drawRulersAndGuides, RULER } from './rulers.js';
import { baselineAt } from './baseline.js';
import { markupNode } from './markup.js';
import { Pyramid } from './pyramid.js';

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
// Precision: holding Shift moves whatever is dragged, grabbed or nudged at a quarter of the speed.
const PRECISION = 0.25;
const LOCKED_SPIKE_PX = 300; // a single move this large while the cursor is locked is a browser glitch: ignored
const NUDGE_PX = 4;          // one arrow-key press, in screen pixels at the current zoom (Shift: a quarter of that)
const NUDGE_SPEED_UP = [[1000, 4], [500, 2]]; // a held arrow (without Shift) moves 2x after 0.5 s, 4x after 1 s
const NUDGE_SETTLE_MS = 600; // a pause this long ends a run of nudges: one undo step, and the magnifier hides
const TOOLBAR_ROOM = 48; // the toolbar floating top left (40px tall + the 8px gap): fit keeps the plot below it

export class PlotCanvas {
  constructor(container, { session, ui, settings, getModels, actions, loupe, coveredRight = () => 0 }) {
    Object.assign(this, { container, session, ui, settings, getModels, actions, loupe, coveredRight });

    this.stage = new Konva.Stage({ container, width: container.clientWidth, height: container.clientHeight });
    this.imageLayer = new Konva.Layer({ listening: false });
    // Not listening: Konva would otherwise hit-test the pointer on every move by reading
    // back pixels of the layer's hit canvas, which is slow (Firefox copies the whole canvas).
    // shapeAt() turns hit-testing on for the moment it needs it: a press or a double-click.
    this.overlay = new Konva.Layer({ listening: false });
    this.screenLayer = new Konva.Layer({ listening: false });
    this.stage.add(this.imageLayer, this.overlay, this.screenLayer);

    this.mode = 'import';     // 'frame' draws the scan; 'xaxis', 'yaxis', 'baseline', 'peaks' and 'markup' the straightened plot
    this.hover = null;        // pointer position in screen pixels, while over the canvas
    this.lastPointer = null;  // last known pointer position in screen pixels (kept after it leaves)
    this.background = null;   // { image, layout } – layout is null for the raw scan
    this.drag = null;         // what the current mouse drag is doing
    this.spaceHeld = false;
    this.shiftHeld = false;
    // While dragging, the pointer that moves things: it follows the mouse, at a quarter of the speed while Shift is held.
    // In client pixels. While Shift is held the real cursor is hidden (and locked, where the browser allows it).
    this.virtual = null;
    this.lastClient = null;   // the real pointer at the last move, to measure how far it went

    this.stage.on('pointerdown', (event) => this.onPointerDown(event));
    this.stage.on('wheel', (event) => this.onWheel(event));
    // The browser's own dblclick: it needs two clicks close together in time and place,
    // unlike Konva's, which pairs any two quick clicks.
    container.addEventListener('dblclick', (event) => this.onDoubleClick(event));
    this.lastUpWasClick = false; // whether the last button release ended a plain click (not a drag)
    this.stage.on('pointermove', () => {
      this.hover = this.lastPointer = this.stage.getPointerPosition();
      if (!this.drag) this.updateCursor();
      this.renderScreen();
    });
    this.stage.on('pointerleave', () => { this.hover = null; this.renderScreen(); });
    window.addEventListener('pointermove', (event) => this.onPointerMove(event));
    window.addEventListener('pointerup', (event) => this.onPointerUp(event));
    container.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space') this.setSpace(false);
      if (event.key === 'Shift') this.setShift(false);
    });
    window.addEventListener('blur', () => this.setShift(false));
    // Entering or leaving the lock (also by Esc): browsers may send one stray move with a bogus position or
    // movement right after, so skip it, then measure moves afresh from wherever the cursor really is.
    document.addEventListener('pointerlockchange', () => { this.lastClient = null; this.skipMoves = 1; this.updateCursor(); });

    // Safari reports trackpad pinches as gesture events rather than Ctrl+wheel.
    let gestureScale = 1;
    container.addEventListener('gesturestart', (event) => { event.preventDefault(); gestureScale = 1; });
    container.addEventListener('gesturechange', (event) => {
      event.preventDefault();
      const bounds = container.getBoundingClientRect();
      this.zoomBy(event.scale / gestureScale, { x: event.clientX - bounds.left, y: event.clientY - bounds.top });
      gestureScale = event.scale;
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  // -------------------------------------------------------------------------
  // What to show

  /** Show an image (the scan or the straightened plot) and fit it to the view. */
  show(mode, image, layout = null) {
    if (this.drag?.type === 'grab') this.endGrab(false);
    this.mode = mode;
    this.updateCursor();
    this.background = image ? { image, layout, pyramid: new Pyramid(image) } : null;
    this.imageLayer.destroyChildren();
    if (image) {
      const { width, height } = this.imageSize();
      this.imageLayer.add(new Konva.Image({ image, width, height }));
    }
    this.fit();
  }

  /** Zoom so the whole image fits with a little room around it. */
  fit() {
    if (!this.background) return this.render();
    const { width, height } = this.imageSize();
    // Leave room for the rulers, when they are showing, and for the toolbar floating top left.
    const rulers = this.rulersVisible();
    const left = 16 + (rulers ? RULER.left : 0);
    const top = 16 + (rulers ? RULER.top : 0) + TOOLBAR_ROOM;
    const room = { width: this.viewWidth() - left - 16, height: this.stage.height() - top - 16 };
    if (room.width <= 0 || room.height <= 0) return this.render(); // not laid out yet: the next resize fits it
    this.fitted = true;
    const scale = Math.min(room.width / width, room.height / height);
    this.setCamera(scale, left + (room.width - width * scale) / 2, top + (room.height - height * scale) / 2);
  }

  /** Width of the canvas the sidebar doesn't cover (it floats over the right edge). */
  viewWidth() {
    return Math.max(0, this.stage.width() - this.coveredRight());
  }

  /** The middle of the uncovered part, in screen pixels. */
  viewCentre() {
    return { x: this.viewWidth() / 2, y: this.stage.height() / 2 };
  }

  /** The view only fits itself the first time it has a size: after that the camera stays where the user left it. */
  resize() {
    this.stage.size({ width: this.container.clientWidth, height: this.container.clientHeight });
    if (this.fitted) this.render();
    else this.fit();
  }

  setCamera(scale, x, y) {
    for (const layer of [this.imageLayer, this.overlay]) {
      layer.scale({ x: scale, y: scale });
      layer.position({ x, y });
    }
    this.ui.zoom = scale;
    this.ui.assignFor = null;   // the assignment menu is placed for the old view, so it closes
    this.render();
  }

  /** Where a peak is on screen, in client (viewport) pixels, or null if it isn't drawn. */
  clientPointOf(id) {
    const point = this.session.points.find((p) => p.id === id);
    if (!point || !this.background || this.mode !== 'peaks') return null;
    const view = plotToView(this.background.layout, point.u, point.v);
    const onStage = this.overlay.getAbsoluteTransform().point(view);
    const bounds = this.container.getBoundingClientRect();
    return { x: bounds.left + onStage.x, y: bounds.top + onStage.y };
  }

  /** The middle of what's on screen, in plot coordinates: where new markup is placed. */
  viewCentrePlot() {
    const at = this.toWorld(this.viewCentre());
    return viewToPlot(this.background.layout, at.x, at.y);
  }

  /** Zoom by a factor, keeping the point `around` (screen pixels) fixed. Defaults to the pointer, or the centre. */
  zoomBy(factor, around = this.hover ?? this.viewCentre()) {
    if (!this.background) return;
    const oldScale = this.scale;
    const newScale = clamp(oldScale * factor, 0.02, 40);
    const position = this.overlay.position();
    const anchor = { x: (around.x - position.x) / oldScale, y: (around.y - position.y) / oldScale };
    this.setCamera(newScale, around.x - anchor.x * newScale, around.y - anchor.y * newScale);
  }

  /** Screen pixels -> image (or view) pixels. */
  toWorld({ x, y }) {
    const position = this.overlay.position();
    return { x: (x - position.x) / this.scale, y: (y - position.y) / this.scale };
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
    this.resizeCorners = [];
    this.cropFrame = null;
    if (this.background) {
      this.updateBackgroundDetail();
      if (this.mode === 'frame' && this.session.corners) this.drawFrame();
      if (this.mode === 'xaxis') this.drawTicks('x');
      if (this.mode === 'yaxis') this.drawTicks('y');
      if (this.mode === 'baseline') this.drawBaseline({ editable: true });
      if (this.mode === 'peaks') {
        if (this.settings.showMarkupInPeaks) this.drawMarkup({ editable: false });
        if (this.settings.showBaselineInPeaks) this.drawBaseline({ editable: false });
        this.drawPoints();
      }
      if (this.mode === 'markup') {
        // The peaks and baseline for reference, not editable here.
        if (this.settings.showBaselineInPeaks) this.drawBaseline({ editable: false });
        this.drawPoints({ editable: false });
        this.drawMarkup({ editable: true });
      }
    }
    if (this.drag?.type === 'box') this.drawBox();
    this.overlay.batchDraw();
    this.renderScreen();
  }

  /** Device pixels per image pixel: pictures are drawn from a copy with about this many pixels. */
  detail() {
    return this.scale * this.overlay.getCanvas().getPixelRatio();
  }

  /** Draw the scan or plot from the downscaled copy that suits the zoom. */
  updateBackgroundDetail() {
    const node = this.imageLayer.findOne('Image');
    if (!node) return;
    const source = this.background.pyramid.forWidth(this.imageSize().width * this.detail());
    if (node.image() !== source) node.image(source);
  }

  /**
   * Whether a box (in image pixels) is at least partly on screen, give or take `margin`
   * screen pixels. Shapes that aren't are skipped when drawing.
   */
  onScreen(x, y, width = 0, height = 0, margin = 0) {
    const topLeft = this.toWorld({ x: -margin, y: -margin });
    const bottomRight = this.toWorld({ x: this.stage.width() + margin, y: this.stage.height() + margin });
    return x + width >= topLeft.x && x <= bottomRight.x && y + height >= topLeft.y && y <= bottomRight.y;
  }

  /** The steps where items are added, selected and dragged: peaks, baseline anchors or markup. */
  editsItems(mode = this.mode) {
    return mode === 'peaks' || mode === 'baseline' || mode === 'markup';
  }

  /** The items being edited in the current step. */
  items() {
    if (this.mode === 'baseline') return this.session.baseline ?? [];
    if (this.mode === 'markup') return this.session.markup;
    return this.session.points;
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
      // Guides mark selected peaks and anchors; markup items have no single point to mark.
      const points = this.mode === 'markup' ? [] : this.items().filter((item) => selected.has(item.id));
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
      const active = this.ui.activeCorner === key;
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
      if (!this.onScreen(x, y, 0, 0, 20)) continue;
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

  drawPoints({ editable = true } = {}) {
    const { layout } = this.background;
    const models = this.getModels();
    const selected = new Set(editable ? this.ui.selection : []);

    for (const point of this.session.points) {
      const { x, y } = plotToView(layout, point.u, point.v);
      const isSelected = selected.has(point.id);
      // Off screen (leaving room for its label): skip it. A selected one keeps its drop line.
      if (!isSelected && !this.onScreen(x, y, 0, 0, 80)) continue;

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
        // Faint markers skip Konva's "perfect draw": with fill, stroke and opacity it paints each
        // shape on a layer-sized buffer canvas and copies it back, which made dragging in Markup crawl.
        ...(editable ? { kind: 'item', itemId: point.id } : { listening: false, opacity: 0.6, perfectDrawEnabled: false }),
      }));
      // A centre dot marks the exact position under the ring.
      this.overlay.add(new Konva.Circle({ x, y, radius: this.px(1.2), fill: COLORS.point, listening: false }));

      if (this.settings.showLabels && models.x.ok) {
        const value = models.x.toValue(point.u).toFixed(this.settings.xDecimals);
        this.addLabel(value, x, y - radius - this.px(18), 'center', COLORS.label);
      }
    }
  }

  /**
   * Text, images and structures. In Markup they can be selected, moved and resized (a
   * single selected item gets corner handles); elsewhere they are a faint, inert reference.
   */
  drawMarkup({ editable }) {
    const { layout } = this.background;
    const selected = new Set(editable ? this.ui.selection : []);
    for (const item of this.session.markup ?? []) {
      const node = markupNode(item, layout, { onLoad: () => this.render(), opacity: editable ? 1 : 0.45, detail: this.detail() });
      if (!this.onScreen(node.x(), node.y(), node.width(), node.height())) continue;
      if (!editable) {
        node.listening(false);
        this.overlay.add(node);
        continue;
      }
      if (item.id === this.ui.cropping && item.kind === 'image') {
        this.drawCropping(item, node);
        continue;
      }
      node.setAttrs({ kind: 'item', itemId: item.id });
      this.overlay.add(node);
      if (!selected.has(item.id)) continue;

      const box = { x: node.x(), y: node.y(), width: node.width(), height: node.height() };
      this.overlay.add(new Konva.Rect({
        ...box, stroke: COLORS.active, strokeWidth: this.px(1.5), dash: [this.px(4), this.px(3)], listening: false,
      }));
      const resizing = this.drag?.type === 'resize';
      if (this.ui.selection.length === 1 && (!this.drag || resizing)) this.addResizeHandles(item.id, box);
    }
  }

  /**
   * The whole picture, where it would be uncropped. The crop is the box `node` covers; the
   * whole picture's box doesn't change while the crop is edited.
   */
  uncroppedBox(item, node) {
    const crop = item.crop ?? { x: 0, y: 0, w: 1, h: 1 };
    const width = node.width() / crop.w;
    const height = node.height() / crop.h;
    return { x: node.x() - crop.x * width, y: node.y() - crop.y * height, width, height };
  }

  /** Crop mode: the whole picture faintly, the kept part at full strength, and handles on its edges. */
  drawCropping(item, node) {
    const full = this.uncroppedBox(item, node);
    const { plot } = this.background.layout;
    const whole = markupNode(
      { ...item, crop: undefined, u: (full.x - plot.x) / plot.w, v: 1 - (full.y - plot.y) / plot.h, w: full.width / plot.w, aspect: full.height / full.width },
      this.background.layout, { detail: this.detail() },
    );
    whole.opacity(0.3);
    this.overlay.add(whole);
    node.setAttrs({ kind: 'crop', edge: 'move', itemId: item.id });
    this.overlay.add(node);

    const box = { x: node.x(), y: node.y(), width: node.width(), height: node.height() };
    this.cropFrame = box;
    this.overlay.add(new Konva.Rect({ ...box, stroke: COLORS.active, strokeWidth: this.px(1.5), listening: false }));
    const size = this.px(9);
    for (const { edge, x, y } of this.cropHandles(box)) {
      this.overlay.add(new Konva.Rect({
        x: x - size / 2, y: y - size / 2, width: size, height: size,
        fill: COLORS.active, stroke: '#fff', strokeWidth: this.px(1.5), hitStrokeWidth: this.px(8),
        kind: 'crop', edge, itemId: item.id,
      }));
    }
  }

  /** The eight crop handles of a box: corners and the middles of the sides. */
  cropHandles(box) {
    const xs = { l: box.x, m: box.x + box.width / 2, r: box.x + box.width };
    const ys = { t: box.y, m: box.y + box.height / 2, b: box.y + box.height };
    return ['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'].map((edge) => ({
      edge,
      x: xs[edge.includes('l') ? 'l' : edge.includes('r') ? 'r' : 'm'],
      y: ys[edge.includes('t') ? 't' : edge.includes('b') ? 'b' : 'm'],
    }));
  }

  /** The crop handle (or 'move', inside the crop) under a screen point; from positions, not pixels. */
  cropHandleAt(screen) {
    if (!this.cropFrame || !screen) return null;
    const at = this.toWorld(screen);
    const near = this.cropHandles(this.cropFrame)
      .find(({ x, y }) => Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= this.px(8));
    if (near) return near.edge;
    const { x, y, width, height } = this.cropFrame;
    return at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height ? 'move' : null;
  }

  /** Move the dragged crop edges (or the whole crop) with the pointer, within the picture. */
  cropItem(drag, at) {
    const item = this.session.markup.find((entry) => entry.id === drag.id);
    if (!item) return;
    const { full, start, edge } = drag;
    const min = this.px(12);
    let [left, top, right, bottom] = start;
    const dx = at.x - drag.at.x;
    const dy = at.y - drag.at.y;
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
    const { plot } = this.background.layout;
    item.crop = {
      x: (left - full.x) / full.width, y: (top - full.y) / full.height,
      w: (right - left) / full.width, h: (bottom - top) / full.height,
    };
    item.u = (left - plot.x) / plot.w;
    item.v = 1 - (top - plot.y) / plot.h;
    item.w = (right - left) / plot.w;
    item.aspect = (bottom - top) / (right - left);
  }

  /** Leave crop mode. `byClick`: a press on the canvas did it, so a double-click it starts is ignored. */
  endCrop({ byClick = false } = {}) {
    if (this.ui.cropping === null) return;
    this.ui.cropping = null;
    if (byClick) this.cropEndedAt = performance.now();
  }

  /** Corner handles that scale the selected item, keeping its proportions (see 'resize' drags). */
  addResizeHandles(itemId, box) {
    const size = this.px(9);
    this.resizeCorners = [];
    for (const corner of ['tl', 'tr', 'bl', 'br']) {
      const x = box.x + (corner[1] === 'r' ? box.width : 0);
      const y = box.y + (corner[0] === 'b' ? box.height : 0);
      this.resizeCorners.push({ corner, x, y });
      this.overlay.add(new Konva.Rect({
        x: x - size / 2, y: y - size / 2, width: size, height: size,
        fill: '#fff', stroke: COLORS.active, strokeWidth: this.px(1.5), hitStrokeWidth: this.px(8),
        kind: 'resize', corner, itemId,
      }));
    }
  }

  /** The resize handle under a screen point, if any; worked out from positions, not pixels. */
  resizeCornerAt(screen) {
    if (this.mode !== 'markup' || this.ui.selection.length !== 1 || !screen) return null;
    const at = this.toWorld(screen);
    return this.resizeCorners?.find(({ x, y }) => Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= this.px(8))?.corner ?? null;
  }

  /** Scale the item being resized so the dragged corner follows the pointer; the opposite corner stays put. */
  resizeItem(drag, at) {
    const { box, fixed, signX, signY, origin } = drag;
    const item = this.session.markup.find((entry) => entry.id === drag.id);
    if (!item) return;
    // How far along the box's diagonal the pointer is, as a multiple of the box.
    const along = ((at.x - fixed.x) * signX * box.width + (at.y - fixed.y) * signY * box.height)
      / (box.width ** 2 + box.height ** 2);
    const factor = Math.max(along, this.px(12) / Math.min(box.width, box.height));
    const width = box.width * factor;
    const height = box.height * factor;
    const left = signX > 0 ? fixed.x : fixed.x - width;
    const top = signY > 0 ? fixed.y : fixed.y - height;
    const { plot } = this.background.layout;
    item.u = (left - plot.x) / plot.w;
    item.v = 1 - (top - plot.y) / plot.h;
    if (item.kind === 'text') item.size = origin.size * factor;
    else item.w = origin.w * factor;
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

  /**
   * The shape under the pointer, or null. Items are redrawn whenever anything changes,
   * and a redraw reaches the hit map only on the next frame, so a quick second click
   * could miss a shape that is plainly there: the hit map is brought up to date first.
   */
  shapeAt(domEvent) {
    this.stage.setPointersPositions(domEvent);
    this.overlay.listening(true);
    this.overlay.drawHit();
    const shape = this.overlay.getIntersection(this.stage.getPointerPosition());
    this.overlay.listening(false);
    return shape;
  }

  onPointerDown(event) {
    if (!this.background) return;
    const evt = event.evt;
    // A press on the canvas leaves any text field, so keys like Delete act on the canvas again.
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) document.activeElement.blur();
    const target = this.shapeAt(evt) ?? this.stage;
    const kind = target.getAttr('kind');
    // A press anywhere but on the picture being cropped finishes cropping.
    if (this.ui.cropping !== null && kind !== 'crop') this.endCrop({ byClick: true });
    const at = this.pointer(evt);
    const additive = evt.shiftKey || evt.ctrlKey || evt.metaKey;

    // While grabbing, a click drops the selection where it is; a right-click cancels.
    if (this.drag?.type === 'grab') {
      if (evt.button === 0) this.endGrab(true);
      if (evt.button === 2) this.endGrab(false);
      this.lastUpWasClick = false;
      return;
    }

    if (evt.button === 1 || (evt.button === 0 && this.spaceHeld)) {
      evt.preventDefault();
      this.drag = { type: 'pan', startClient: { x: evt.clientX, y: evt.clientY }, startPosition: this.overlay.position() };
      return;
    }

    if (evt.button !== 0) return;
    // Arrow keys nudge the corner last pressed; a press anywhere else in Frame lets go of it.
    if (this.mode === 'frame') this.ui.activeCorner = kind === 'corner' ? target.getAttr('key') : null;

    if (kind === 'crop') {
      const id = target.getAttr('itemId');
      const item = this.session.markup.find((entry) => entry.id === id);
      const node = markupNode(item, this.background.layout);
      const full = this.uncroppedBox(item, node);
      const start = [node.x(), node.y(), node.x() + node.width(), node.y() + node.height()];
      this.drag = { type: 'crop', id, edge: target.getAttr('edge'), full, start, at, startClient: { x: evt.clientX, y: evt.clientY } }; // start: [left, top, right, bottom]
      this.ui.dragging = true;
    } else if (kind === 'resize') {
      const id = target.getAttr('itemId');
      const item = this.session.markup.find((entry) => entry.id === id);
      const box = markupNode(item, this.background.layout).getClientRect();
      const corner = target.getAttr('corner');
      const signX = corner[1] === 'r' ? 1 : -1;
      const signY = corner[0] === 'b' ? 1 : -1;
      // The opposite corner stays where it is.
      const fixed = { x: box.x + (signX > 0 ? 0 : box.width), y: box.y + (signY > 0 ? 0 : box.height) };
      this.drag = { type: 'resize', id, box, fixed, signX, signY, origin: { size: item.size, w: item.w } };
      this.ui.dragging = true;
    } else if (kind === 'corner') {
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
    if (this.drag && this.drag.type !== 'pan') {
      this.startVirtualPointer({ x: evt.clientX, y: evt.clientY });
      this.setShift(evt.shiftKey);
    }
    this.updateCursor();
    this.render();
  }

  onPointerMove(event) {
    if (!this.drag) return;
    const drag = this.drag;
    // Panning follows the real pointer; everything else follows the virtual one (slowed by Shift).
    const at = drag.type === 'pan' ? this.pointer(event) : this.followPointer(event);
    if (drag.type === 'pan') this.hover = this.stage.getPointerPosition();

    if (drag.type === 'pan') {
      const x = drag.startPosition.x + event.clientX - drag.startClient.x;
      const y = drag.startPosition.y + event.clientY - drag.startClient.y;
      return this.setCamera(this.scale, x, y);
    }

    if (drag.type === 'corner') {
      const { width, height } = this.imageSize();
      const corner = { x: clamp(at.x, 0, width), y: clamp(at.y, 0, height) };
      this.session.corners[drag.key] = corner;
      this.showLoupe(corner);
    }

    if (drag.type === 'tick') {
      const { u, v } = viewToPlot(this.background.layout, at.x, at.y);
      const limit = this.settings.marginPercent / 100;
      const pos = drag.axis === 'x' ? u : v;
      const tickPos = clamp(pos, -limit, 1 + limit);
      this.session.axes[drag.axis].ticks[drag.index].pos = tickPos;
      // Magnify where the tick meets its axis (its handle), not the pointer, which may be anywhere along the line.
      const handle = drag.axis === 'x' ? plotToView(this.background.layout, tickPos, 0) : plotToView(this.background.layout, 0, tickPos);
      this.showLoupe(handle);
    }

    if (drag.type === 'items') {
      if (!drag.moved && !movedPastTolerance(drag.startClient, this.virtual)) return;
      drag.moved = true;
      this.moveSelection(drag, at);
    }

    if (drag.type === 'grab') this.moveSelection(drag, at);

    if (drag.type === 'resize') this.resizeItem(drag, at);

    if (drag.type === 'crop') this.cropItem(drag, at);

    if (drag.type === 'box') drag.end = at;
    this.render();
  }

  onPointerUp(event) {
    const drag = this.drag;
    if (!drag || drag.type === 'grab') return; // a grab ends with a click, Enter or Esc
    // A press that didn't move: on empty space or on an item. Double-clicks need two of these.
    const end = this.virtual ?? { x: event.clientX, y: event.clientY };
    this.lastUpWasClick = (drag.type === 'box' && !movedPastTolerance(drag.startClient, end))
      || (drag.type === 'items' && !drag.moved)
      || (drag.type === 'crop' && !movedPastTolerance(drag.startClient, end));
    this.drag = null;
    this.stopVirtualPointer();
    this.updateCursor();
    this.hideLoupe();
    if (this.ui.dragging) {
      this.ui.dragging = false;
      this.actions.dragEnded();
    }

    if (drag.type === 'box') {
      const isClick = !movedPastTolerance(drag.startClient, end);
      const inside = isClick ? [] : this.itemsInBox(drag.start, drag.end);
      if (drag.additive) this.actions.select([...new Set([...this.ui.selection, ...inside])]);
      else this.actions.select(inside);
    }
    this.render();
  }

  /** Move the selected items by how far the pointer has moved since `drag.start`. */
  moveSelection(drag, at) {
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

  /** Double-click on empty space adds an item, as long as neither click was part of a drag. */
  onDoubleClick(event) {
    if (!this.background || !this.editsItems() || !this.lastUpWasClick) return;
    // The first click of this double-click finished cropping: that's all it does.
    if (performance.now() - (this.cropEndedAt ?? -Infinity) < 600) return;
    const shape = this.shapeAt(event);
    if (shape?.getAttr('kind') === 'crop') return this.endCrop();
    if (shape?.getAttr('kind') === 'item') {
      // Double-clicking a peak suggests assignments for it; a markup item opens its settings.
      if (this.mode === 'peaks') this.actions.openAssignments(shape.getAttr('itemId'));
      // An image opens the crop overlay; text and structures open their settings.
      if (this.mode === 'markup') {
        const id = shape.getAttr('itemId');
        const item = this.session.markup.find((entry) => entry.id === id);
        if (item?.kind === 'image') this.actions.startCrop(id);
        else this.actions.editMarkup(id);
      }
      return;
    }
    const at = this.pointer(event);
    this.actions.addItem(viewToPlot(this.background.layout, at.x, at.y));
  }

  /**
   * Scrolling pans and pinching zooms, as in most canvas software. A trackpad pinch
   * arrives as a wheel event with ctrlKey set, the same as Ctrl+wheel on a mouse.
   */
  onWheel(event) {
    const evt = event.evt;
    evt.preventDefault();
    if (!this.background) return;
    const unit = evt.deltaMode === 1 ? 16 : evt.deltaMode === 2 ? this.stage.height() : 1; // lines or pages -> pixels
    const dx = evt.deltaX * unit;
    const dy = evt.deltaY * unit;

    if (evt.ctrlKey || evt.metaKey) {
      this.zoomBy(Math.exp(-clamp(dy, -50, 50) * 0.01), this.stage.getPointerPosition());
      return;
    }
    const [panX, panY] = evt.shiftKey && !dx ? [dy, 0] : [dx, dy];
    const position = this.overlay.position();
    this.setCamera(this.scale, position.x - panX, position.y - panY);
  }

  onKeyDown(event) {
    if (isTyping(event) || document.querySelector('dialog[open]')) return;

    if (event.code === 'Space') {
      // Only take Space while the pointer is over the canvas, so it still presses buttons elsewhere.
      if (this.hover && this.background) {
        event.preventDefault();
        document.activeElement?.blur?.();
        this.setSpace(true);
      }
      return;
    }
    if (event.key === 'Shift') this.setShift(true);
    if (this.drag?.type === 'grab') {
      if (event.key === 'Enter') { event.preventDefault(); this.endGrab(true); }
      if (event.key === 'Escape') { event.preventDefault(); this.endGrab(false); }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'g') this.startGrab();
    if (key === 't' && this.mode === 'markup' && this.background) {
      event.preventDefault();
      const screen = this.lastPointer ?? this.viewCentre();
      const at = this.toWorld(screen);
      this.actions.addItem(viewToPlot(this.background.layout, at.x, at.y));
    }
    if (key === '+' || key === '=') this.zoomBy(1.25);
    if (key === '-' || key === '_') this.zoomBy(0.8);
    if (key === '0') this.fit();
    if (event.key.startsWith('Arrow')) this.nudge(event);
  }

  // -------------------------------------------------------------------------
  // Precision: Shift slows dragging; arrow keys nudge.

  startVirtualPointer(client) {
    this.virtual = { ...client };
    this.lastClient = { ...client };
  }

  stopVirtualPointer() {
    this.virtual = null;
    this.lastClient = null;
    this.updateLock();
    this.updateCursor();
  }

  /** Advance the virtual pointer by this move (a quarter of it with Shift) and return it in view pixels. */
  followPointer(event) {
    const locked = document.pointerLockElement === this.container;
    let dx = 0, dy = 0;
    if (this.skipMoves > 0) {
      this.skipMoves -= 1;
    } else if (locked) {
      dx = event.movementX; dy = event.movementY;
      if (Math.hypot(dx, dy) > LOCKED_SPIKE_PX) dx = dy = 0; // a known browser glitch, not a hand movement
    } else {
      if (this.lastClient) { dx = event.clientX - this.lastClient.x; dy = event.clientY - this.lastClient.y; }
      this.lastClient = { x: event.clientX, y: event.clientY };
    }
    const factor = event.shiftKey ? PRECISION : 1;
    this.virtual ??= { x: event.clientX, y: event.clientY };
    this.virtual = { x: this.virtual.x + dx * factor, y: this.virtual.y + dy * factor };
    const bounds = this.container.getBoundingClientRect();
    this.hover = this.lastPointer = { x: this.virtual.x - bounds.left, y: this.virtual.y - bounds.top };
    return this.toWorld(this.hover);
  }

  /**
   * Shift held or let go. During a drag or grab, Shift hides the cursor and locks it where it is, so it
   * comes back next to the slowed-down point. Where the browser refuses the lock, the cursor is only hidden.
   */
  setShift(held) {
    this.shiftHeld = held;
    this.updateLock();
    this.updateCursor();
  }

  /** Locked while Shift is held during a drag or grab; asked for once each time, as the browser may refuse. */
  updateLock() {
    const want = this.shiftHeld && this.virtual !== null;
    const locked = document.pointerLockElement === this.container;
    if (want && !locked && !this.lockAsked) {
      this.lockAsked = true;
      try {
        // Refused (not allowed here, or too soon after the last lock): the cursor is still hidden, which is enough.
        this.container.requestPointerLock?.()?.catch?.(() => {});
      } catch { /* older browsers throw instead */ }
    }
    if (!want) {
      this.lockAsked = false;
      if (locked) document.exitPointerLock();
    }
  }

  /**
   * Arrow keys move the selection, the active tick (X axis: left and right; Y axis: up and down)
   * or the last-dragged frame corner by 4 screen pixels; Shift+arrow by 1. Holding an arrow speeds it up.
   */
  nudge(event) {
    if (!this.background || this.drag) return;
    const [ax, ay] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key] ?? [0, 0];
    if (!ax && !ay) return;
    const now = performance.now();
    if (!event.repeat || this.nudgeStart === undefined) this.nudgeStart = now;
    const held = now - this.nudgeStart;
    const boost = event.shiftKey ? 1 : (NUDGE_SPEED_UP.find(([after]) => held > after)?.[1] ?? 1);
    const step = (NUDGE_PX * (event.shiftKey ? PRECISION : 1) * boost) / this.scale; // in view pixels
    const dx = ax * step, dy = ay * step;
    const layout = this.background.layout;
    let magnify = null;

    if (this.mode === 'frame') {
      const key = this.ui.activeCorner;
      if (!key) return;
      const { width, height } = this.imageSize();
      const corner = this.session.corners[key];
      magnify = { x: clamp(corner.x + dx, 0, width), y: clamp(corner.y + dy, 0, height) };
      this.session.corners[key] = magnify;
    } else if (this.mode === 'xaxis' || this.mode === 'yaxis') {
      const tick = this.ui.activeTick;
      const axis = this.mode[0];
      if (!tick || tick.axis !== axis || (axis === 'x' ? !ax : !ay)) return;
      const limit = this.settings.marginPercent / 100;
      const entry = this.session.axes[axis].ticks[tick.index];
      entry.pos = clamp(entry.pos + (axis === 'x' ? dx / layout.plot.w : -dy / layout.plot.h), -limit, 1 + limit);
      magnify = axis === 'x' ? plotToView(layout, entry.pos, 0) : plotToView(layout, 0, entry.pos);
    } else if (this.editsItems() && this.ui.selection.length) {
      this.moveSelection({ start: { x: 0, y: 0 }, origins: this.selectedOrigins() }, { x: dx, y: dy });
    } else {
      return;
    }
    event.preventDefault();
    if (magnify) this.showLoupe(magnify);
    this.render();
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = setTimeout(() => { this.hideLoupe(); this.actions.dragEnded(); }, NUDGE_SETTLE_MS);
  }

  /** G: the selection follows the pointer until a click or Enter drops it, or Esc cancels. */
  startGrab() {
    if (!this.background || !this.editsItems() || !this.ui.selection.length || this.drag) return;
    const screen = this.lastPointer ?? this.viewCentre();
    this.drag = { type: 'grab', start: this.toWorld(screen), origins: this.selectedOrigins() };
    this.ui.dragging = true;
    this.ui.grabbing = true;
    const bounds = this.container.getBoundingClientRect();
    this.startVirtualPointer({ x: bounds.left + screen.x, y: bounds.top + screen.y });
    this.lastClient = null; // the first move after G measures from wherever the mouse really is
    this.setShift(this.shiftHeld);
    this.updateCursor();
  }

  endGrab(keep) {
    const drag = this.drag;
    if (drag?.type !== 'grab') return;
    if (!keep) {
      for (const item of this.items()) {
        const origin = drag.origins.get(item.id);
        if (origin) Object.assign(item, origin);
      }
    }
    this.drag = null;
    this.stopVirtualPointer();
    this.ui.dragging = false;
    this.ui.grabbing = false;
    this.updateCursor();
    this.actions.dragEnded();
    this.render();
  }

  setSpace(held) {
    if (this.spaceHeld === held) return;
    this.spaceHeld = held;
    this.updateCursor();
  }

  updateCursor() {
    let cursor = '';
    const corner = this.resizeCornerAt(this.hover);
    const cropEdge = this.drag?.type === 'crop' ? this.drag.edge : this.cropHandleAt(this.hover);
    const CROP_CURSORS = { move: 'move', t: 'ns-resize', b: 'ns-resize', l: 'ew-resize', r: 'ew-resize', tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize' };
    if (this.virtual && this.shiftHeld) cursor = 'none'; // precision: watch the point and the magnifier instead
    else if (this.drag?.type === 'grab') cursor = 'move';
    else if (cropEdge && this.ui.cropping !== null) cursor = CROP_CURSORS[cropEdge];
    else if (this.drag?.type === 'resize' || corner) {
      const key = this.drag?.type === 'resize' ? (this.drag.signX === this.drag.signY ? 'tl' : 'tr') : corner;
      cursor = key === 'tl' || key === 'br' ? 'nwse-resize' : 'nesw-resize';
    }
    else if (this.spaceHeld) cursor = 'grab';
    else if (this.editsItems()) cursor = 'crosshair';
    this.container.style.cursor = cursor;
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
        const { x, y } = this.mode === 'markup' ? this.markupCentre(item) : plotToView(layout, item.u, item.v);
        return x >= left && x <= right && y >= top && y <= bottom;
      })
      .map((item) => item.id);
  }

  /** The centre of a markup item's box, in view pixels. */
  markupCentre(item) {
    const box = markupNode(item, this.background.layout).getClientRect(); // a detached shape: in view pixels
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }

  // -------------------------------------------------------------------------
  // Loupe: a magnified view of the handle being dragged (centered on the handle, not the pointer).

  showLoupe(at) {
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

    // Sit in the bottom corner of the uncovered view, away from the handle.
    const onScreen = this.overlay.getAbsoluteTransform().point(at);
    const pointerOnRight = onScreen.x > this.viewWidth() / 2;
    canvas.style.left = pointerOnRight ? 'var(--float-gap)' : '';
    canvas.style.right = pointerOnRight ? '' : `calc(${this.coveredRight()}px + var(--float-gap))`;
    canvas.hidden = false;
    this.ui.magnifying = true;
  }

  hideLoupe() {
    if (this.loupe) this.loupe.hidden = true;
    this.ui.magnifying = false;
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

/** Whether a pointer at `point` (client pixels) has moved far enough from `startClient` to count as a drag. */
const movedPastTolerance = (startClient, point) =>
  Math.hypot(point.x - startClient.x, point.y - startClient.y) > CLICK_TOLERANCE;

const isTyping = (event) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName);
