// The drawing surface, built on Konva.
//
// The canvas owns no data: it draws the state it is given (see context.ts) and turns
// pointer and keyboard input into the edits it is allowed to make. What it draws is split
// into parts that each redraw on their own (scene/index.ts); input becomes one gesture at a
// time (input/gestures.ts).
//
// Controls (laid out for trackpads as much as mice)
//   Click                    select; Shift/Ctrl+click adds to the selection
//   Drag                     move a handle, tick or the selected items; on empty space, select with a box
//   Shift (while dragging)   a quarter of the speed, for precise placement
//   Arrow keys               nudge the selection, active tick or corner; Shift for a quarter of the step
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
//   overlay      handles, ticks, peaks and markup          (zooms and pans)
//   screenLayer  rulers and guides                         (fixed to the screen)

import Konva from 'konva';
import { reactive, ref, shallowRef, watchEffect, effectScope, type DeepReadonly } from 'vue';
import { LAYOUT } from '../config/layout';
import { clamp, plotToView, viewToPlot } from '../domain/geometry';
import type { PlotLayout, UV, XY } from '../domain/types';
import { Pyramid } from '../media/pyramid';
import { markupNode } from '../render/markup-node';
import { Camera } from './camera';
import type { Background, CanvasEdits, CanvasReads } from './context';
import {
  cropGesture, editsSession, findMarkup, moveGesture, movedPastTolerance, resizeGesture,
  type CanvasGesture, type GestureHost,
} from './input/gestures';
import { isArrow, Nudger } from './input/nudge';
import { PrecisionPointer } from './input/precision';
import { Loupe } from './loupe';
import type { MarkupHandles, SceneContext } from './scene/context';
import { drawScene } from './scene/index';
import type { CropEdge } from './scene/markup';
import { drawRulersAndGuides } from './scene/rulers';
import { themeColors, watchThemeChanges } from './theme';

/** What the rest of the app can do with the canvas. */
export interface PlotCanvas {
  /** Show the scan (Frame) or the straightened plot (later steps), or nothing, and fit it to the view. */
  show(background: Background | null): void;
  /** Zoom so the whole image fits, clear of the rulers and the toolbar. */
  fit(): void;
  zoomBy(factor: number): void;
  /** Where a peak is drawn, in client (viewport) pixels, or null if it isn't drawn. */
  clientPointOf(id: number): XY | null;
  /** The middle of the uncovered view, in plot coordinates: where new markup goes. */
  viewCentrePlot(): UV | null;
  /** World pixels (the scan's or the straightened plot's) to client pixels. */
  toClient(world: XY): XY;
  destroy(): void;
}

export interface CanvasElements {
  host: HTMLElement;
  /** The magnifier's canvas. */
  loupe: HTMLCanvasElement;
}

export function createPlotCanvas(elements: CanvasElements, read: CanvasReads, edits: CanvasEdits): PlotCanvas {
  const canvas = new KonvaPlotCanvas(elements, read, edits);
  return {
    show: (background) => canvas.show(background),
    fit: () => canvas.fit(),
    zoomBy: (factor) => canvas.zoomBy(factor),
    clientPointOf: (id) => canvas.clientPointOf(id),
    viewCentrePlot: () => canvas.viewCentrePlot(),
    toClient: (world) => canvas.toClient(world),
    destroy: () => canvas.destroy(),
  };
}

const CROP_CURSORS: Record<CropEdge | 'move', string> = {
  move: 'move', t: 'ns-resize', b: 'ns-resize', l: 'ew-resize', r: 'ew-resize',
  tl: 'nwse-resize', br: 'nwse-resize', tr: 'nesw-resize', bl: 'nesw-resize',
};
/** Ignore a double-click whose first click finished cropping. */
const CROP_END_GRACE_MS = 600;

type ShownBackground = Background & { pyramid: Pyramid };

class KonvaPlotCanvas {
  private readonly stage: Konva.Stage;
  private readonly imageLayer = new Konva.Layer({ listening: false });
  // Not listening: Konva would otherwise hit-test the pointer on every move by reading back
  // pixels of the hit canvas, which is slow. shapeAt() turns hit-testing on when it is needed.
  private readonly overlay = new Konva.Layer({ listening: false });
  private readonly screenLayer = new Konva.Layer({ listening: false });
  private readonly camera: Camera;
  private readonly loupe: Loupe;
  private readonly pointer: PrecisionPointer;
  private readonly nudger: Nudger;

  private readonly size = reactive({ width: 0, height: 0 });
  private readonly background = shallowRef<ShownBackground | null>(null);
  private readonly gesture = shallowRef<CanvasGesture | null>(null);
  /** The pointer over the canvas, in screen pixels (null when it is elsewhere). */
  private readonly hover = shallowRef<XY | null>(null);
  /** Bumped to redraw everything, e.g. when a picture has loaded. */
  private readonly version = ref(0);
  private readonly handles: MarkupHandles = { resizeCorners: [], cropFrame: null };

  /** The last pointer position over the canvas, kept after it leaves (for G and T). */
  private lastPointer: XY | null = null;
  private spaceHeld = false;
  private fitted = false;
  /** Whether the last button release ended a plain click (not a drag): double-clicks need two. */
  private lastUpWasClick = false;
  private cropEndedAt = -Infinity;
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly elements: CanvasElements, private readonly read: CanvasReads, private readonly edits: CanvasEdits) {
    const { host } = elements;
    this.stage = new Konva.Stage({ container: host as HTMLDivElement, width: host.clientWidth, height: host.clientHeight });
    this.stage.add(this.imageLayer, this.overlay, this.screenLayer);
    this.size.width = host.clientWidth;
    this.size.height = host.clientHeight;
    this.camera = new Camera([this.imageLayer, this.overlay], (scale) => edits.setZoom(scale));
    this.loupe = new Loupe(elements.loupe, (showing) => edits.setMagnifying(showing));
    this.pointer = new PrecisionPointer(host, () => this.updateCursor(), () => this.onLockLost());
    this.nudger = new Nudger(() => {
      this.loupe.hide();
      if (this.read.ui.gesture === 'nudge') edits.setGesture('idle');
    });

    this.startDrawing();
    this.listen();
  }

  // ---------------------------------------------------------------------------
  // What to show, and the camera

  show(background: Background | null) {
    if (this.gesture.value?.type === 'grab') this.endGrab(false);
    this.background.value = background && { ...background, pyramid: new Pyramid(background.image) };
    this.imageLayer.destroyChildren();
    if (background) {
      const { width, height } = this.imageSize();
      this.imageLayer.add(new Konva.Image({ image: background.image, width, height }));
    }
    this.updateCursor();
    this.fit();
  }

  fit() {
    if (!this.background.value) return;
    const { width, height } = this.imageSize();
    const pad = LAYOUT.fitPadding;
    const rulers = this.rulersShown();
    const left = pad + (rulers ? LAYOUT.ruler.left : 0);
    const top = pad + (rulers ? LAYOUT.ruler.top : 0) + LAYOUT.toolbarRoom;
    const room = { width: this.viewWidth() - left - pad, height: this.viewHeight() - top - pad };
    if (room.width <= 0 || room.height <= 0) return; // not laid out yet: the next resize fits it
    this.fitted = true;
    const scale = Math.min(room.width / width, room.height / height);
    this.setCamera(scale, left + (room.width - width * scale) / 2, top + (room.height - height * scale) / 2);
  }

  zoomBy(factor: number, around: XY = this.hover.value ?? this.viewCentre()) {
    if (!this.background.value) return;
    this.camera.zoomAround(factor, around);
    this.edits.closeAssignments();
  }

  clientPointOf(id: number): XY | null {
    const point = this.read.session.points.find((p) => p.id === id);
    const layout = this.plotLayout();
    if (!point || !layout || this.read.step().id !== 'peaks') return null;
    return this.toClient(plotToView(layout, point.u, point.v));
  }

  viewCentrePlot(): UV | null {
    const layout = this.plotLayout();
    if (!layout) return null;
    const at = this.camera.toWorld(this.viewCentre());
    return viewToPlot(layout, at.x, at.y);
  }

  toClient(world: XY): XY {
    const screen = this.camera.toScreen(world);
    const bounds = this.elements.host.getBoundingClientRect();
    return { x: bounds.left + screen.x, y: bounds.top + screen.y };
  }

  destroy() {
    for (const stop of this.cleanup) stop();
    this.pointer.destroy();
    this.loupe.hide();
    this.stage.destroy();
  }

  private setCamera(scale: number, x: number, y: number) {
    this.camera.set(scale, x, y);
    this.edits.closeAssignments(); // the assignment menu is placed for the old view, so it closes
  }

  /** The view only fits itself the first time it has a size: after that the camera stays where the user left it. */
  private resize() {
    const { host } = this.elements;
    this.stage.size({ width: host.clientWidth, height: host.clientHeight });
    this.size.width = host.clientWidth;
    this.size.height = host.clientHeight;
    if (!this.fitted) this.fit();
  }

  /** Width of the canvas the sidebar doesn't cover (a card over the right edge, wide windows). */
  private viewWidth() {
    return Math.max(0, this.size.width - this.read.covered().right);
  }

  /** Height of the canvas the sidebar doesn't cover (a sheet over the bottom, narrow windows). */
  private viewHeight() {
    return Math.max(0, this.size.height - this.read.covered().bottom);
  }

  private viewCentre(): XY {
    return { x: this.viewWidth() / 2, y: this.viewHeight() / 2 };
  }

  private imageSize() {
    const image = this.background.value!.image;
    return { width: (image as HTMLImageElement).naturalWidth || image.width, height: (image as HTMLImageElement).naturalHeight || image.height };
  }

  private plotLayout(): PlotLayout | null {
    return this.background.value?.layout ?? null;
  }

  private rulersShown() {
    return this.read.step().rulers && this.read.settings.showRulers;
  }

  /** The pointer position in world pixels. */
  private worldPointer(event: MouseEvent): XY {
    const bounds = this.elements.host.getBoundingClientRect();
    return this.camera.toWorld({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
  }

  // ---------------------------------------------------------------------------
  // Drawing: reactive effects that redraw what changed

  private startDrawing() {
    const scene: SceneContext = {
      read: this.read,
      camera: this.camera,
      background: () => this.background.value,
      layout: () => this.background.value!.layout!,
      gesture: () => this.gesture.value as DeepReadonly<CanvasGesture> | null,
      onScreen: (x, y, width = 0, height = 0, margin = 0) => {
        const topLeft = this.camera.toWorld({ x: -margin, y: -margin });
        const bottomRight = this.camera.toWorld({ x: this.size.width + margin, y: this.size.height + margin });
        return x + width >= topLeft.x && x <= bottomRight.x && y + height >= topLeft.y && y <= bottomRight.y;
      },
      detail: () => this.camera.view.scale * this.overlay.getCanvas().getPixelRatio(),
      invalidate: () => { this.version.value++; },
      handles: this.handles,
    };
    this.cleanup.push(drawScene(this.overlay, scene, () => this.version.value));

    const theme = watchThemeChanges();
    this.cleanup.push(theme.stop);
    const scope = effectScope();
    scope.run(() => {
      // The scan or plot is drawn from the downscaled copy that suits the zoom.
      watchEffect(() => {
        const background = this.background.value;
        const node = this.imageLayer.findOne<Konva.Image>('Image');
        if (!background || !node) return;
        const source = background.pyramid.forWidth(this.imageSize().width * this.camera.view.scale * this.overlay.getCanvas().getPixelRatio());
        if (node.image() !== source) node.image(source);
        this.imageLayer.batchDraw();
      });
      // Rulers and guides, in screen space.
      watchEffect(() => {
        void theme.version.value;
        this.screenLayer.destroyChildren();
        const background = this.background.value;
        if (background?.layout && this.read.step().rulers) {
          const selected = new Set(this.read.ui.selection);
          // Guides mark selected peaks and anchors; markup items have no single point to mark.
          const points = this.read.step().items === 'markup' ? [] : this.read.items().filter((item) => selected.has(item.id));
          drawRulersAndGuides(this.screenLayer, {
            width: this.size.width,
            height: this.size.height,
            camera: { ...this.camera.view },
            layout: background.layout,
            hover: this.gesture.value?.type === 'pan' ? null : this.hover.value,
          }, this.read.models(), points, this.read.settings, themeColors(this.elements.host));
        }
        this.screenLayer.batchDraw();
      });
    });
    this.cleanup.push(() => scope.stop());
  }

  // ---------------------------------------------------------------------------
  // Input

  private listen() {
    const { host } = this.elements;
    const abort = new AbortController();
    const signal = abort.signal;
    this.cleanup.push(() => abort.abort());

    this.stage.on('pointerdown', (event) => this.onPointerDown(event.evt as PointerEvent));
    this.stage.on('wheel', (event) => this.onWheel(event.evt));
    this.stage.on('pointermove', () => {
      const at = this.stage.getPointerPosition();
      this.hover.value = at;
      this.lastPointer = at;
      if (!this.gesture.value) this.updateCursor();
    });
    this.stage.on('pointerleave', () => { this.hover.value = null; });
    // The browser's own dblclick: it needs two clicks close together in time and place, unlike Konva's.
    host.addEventListener('dblclick', (event) => this.onDoubleClick(event), { signal });
    host.addEventListener('contextmenu', (event) => event.preventDefault(), { signal });
    window.addEventListener('pointermove', (event) => this.onPointerMove(event), { signal });
    window.addEventListener('pointerup', (event) => this.onPointerUp(event), { signal });
    window.addEventListener('keydown', (event) => this.onKeyDown(event), { signal });
    window.addEventListener('keyup', (event) => {
      if (event.code === 'Space') this.setSpace(false);
      if (event.key === 'Shift') this.pointer.setShift(false);
    }, { signal });
    window.addEventListener('blur', () => this.pointer.setShift(false), { signal });

    // Safari reports trackpad pinches as gesture events rather than Ctrl+wheel.
    let gestureScale = 1;
    type SafariGesture = UIEvent & { scale: number; clientX: number; clientY: number };
    host.addEventListener('gesturestart', (event) => { event.preventDefault(); gestureScale = 1; }, { signal });
    host.addEventListener('gesturechange', (event) => {
      const gesture = event as SafariGesture;
      event.preventDefault();
      const bounds = host.getBoundingClientRect();
      this.zoomBy(gesture.scale / gestureScale, { x: gesture.clientX - bounds.left, y: gesture.clientY - bounds.top });
      gestureScale = gesture.scale;
    }, { signal });

    const resizeObserver = new ResizeObserver(() => this.resize());
    resizeObserver.observe(host);
    this.cleanup.push(() => resizeObserver.disconnect());
  }

  /**
   * The shape under the pointer, or null. Shapes are redrawn whenever anything changes, and
   * a redraw reaches the hit map only on the next frame, so the hit map is brought up to date first.
   */
  private shapeAt(event: MouseEvent): Konva.Shape | null {
    this.stage.setPointersPositions(event);
    this.overlay.listening(true);
    this.overlay.drawHit();
    const shape = this.overlay.getIntersection(this.stage.getPointerPosition()!);
    this.overlay.listening(false);
    return shape;
  }

  private host(): GestureHost {
    return {
      read: this.read,
      edits: this.edits,
      camera: this.camera,
      layout: () => this.plotLayout()!,
      imageSize: () => this.imageSize(),
      magnify: (at) => this.magnify(at),
    };
  }

  private onPointerDown(event: PointerEvent) {
    if (!this.background.value) return;
    // A press on the canvas leaves any field or button, so keys like Delete and the arrows act on the canvas.
    const focused = document.activeElement as HTMLElement | null;
    if (focused && focused !== document.body) focused.blur();
    const target = this.shapeAt(event);
    const kind = target?.getAttr('kind') as string | undefined;
    // A press anywhere but on the picture being cropped finishes cropping.
    if (this.read.ui.cropping !== null && kind !== 'crop') {
      this.edits.stopCropping();
      this.cropEndedAt = performance.now();
    }

    // While grabbing, a click drops the selection where it is; a right-click cancels.
    if (this.gesture.value?.type === 'grab') {
      if (event.button === 0) this.endGrab(true);
      if (event.button === 2) this.endGrab(false);
      this.lastUpWasClick = false;
      return;
    }

    const client = { x: event.clientX, y: event.clientY };
    if (event.button === 1 || (event.button === 0 && this.spaceHeld)) {
      event.preventDefault();
      this.begin({ type: 'pan', startClient: client, startCamera: this.camera.position }, event);
      return;
    }
    if (event.button !== 0) return;

    const step = this.read.step();
    const at = this.worldPointer(event);
    // Arrow keys nudge the corner last pressed; a press anywhere else in Frame lets go of it.
    if (step.canvas === 'scan') this.edits.setActiveCorner(kind === 'corner' ? target!.getAttr('key') : null);

    const host = this.host();
    const id = target?.getAttr('itemId') as number;
    let next: CanvasGesture | null = null;
    if (kind === 'crop') {
      next = cropGesture(host, id, target!.getAttr('edge'), at, client);
    } else if (kind === 'resize') {
      next = resizeGesture(host, id, target!.getAttr('corner'));
    } else if (kind === 'corner') {
      next = { type: 'corner', key: target!.getAttr('key') };
    } else if (kind === 'tick') {
      const tick = { axis: target!.getAttr('axis'), index: target!.getAttr('index') };
      this.edits.setActiveTick(tick);
      next = { type: 'tick', ...tick };
    } else if (kind === 'item') {
      const additive = event.shiftKey || event.ctrlKey || event.metaKey;
      if (additive) {
        this.edits.toggleSelected(id);
        if (!this.read.ui.selection.includes(id)) return;
      } else if (!this.read.ui.selection.includes(id)) {
        this.edits.select([id]);
      }
      next = { type: 'items', start: at, startClient: client, origins: this.edits.selectedPositions(), moved: false };
    } else if (step.items) {
      next = { type: 'box', start: at, end: at, startClient: client, additive: event.shiftKey || event.ctrlKey || event.metaKey };
    }
    if (next) this.begin(next, event);
    this.updateCursor();
  }

  private begin(gesture: CanvasGesture, event: PointerEvent) {
    this.nudger.settle();
    this.gesture.value = gesture;
    if (editsSession(gesture)) this.edits.setGesture('drag');
    if (gesture.type !== 'pan') {
      this.pointer.start({ x: event.clientX, y: event.clientY });
      this.pointer.setShift(event.shiftKey);
    }
  }

  private onPointerMove(event: PointerEvent) {
    this.pointer.observe(event);
    const gesture = this.gesture.value;
    if (!gesture) return;
    if (gesture.type === 'pan') {
      this.hover.value = this.stage.getPointerPosition();
      const { startCamera, startClient } = gesture;
      this.setCamera(this.camera.scale, startCamera.x + event.clientX - startClient.x, startCamera.y + event.clientY - startClient.y);
      return;
    }
    // Everything but panning follows the precision pointer (slowed by Shift).
    const client = this.pointer.follow(event);
    const bounds = this.elements.host.getBoundingClientRect();
    const screen = { x: client.x - bounds.left, y: client.y - bounds.top };
    this.hover.value = screen;
    this.lastPointer = screen;
    const next = moveGesture(this.host(), gesture, this.camera.toWorld(screen), client);
    if (next !== gesture) this.gesture.value = next;
  }

  private onPointerUp(event: PointerEvent) {
    const gesture = this.gesture.value;
    if (!gesture || gesture.type === 'grab') return; // a grab ends with a click, Enter or Esc
    const end = this.pointer.position ?? { x: event.clientX, y: event.clientY };
    // A press that didn't move, on empty space or on an item. Double-clicks need two of these.
    this.lastUpWasClick = (gesture.type === 'box' && !movedPastTolerance(gesture.startClient, end))
      || (gesture.type === 'items' && !gesture.moved)
      || (gesture.type === 'crop' && !movedPastTolerance(gesture.startClient, end));
    this.gesture.value = null;
    this.pointer.stop();
    this.loupe.hide();
    if (editsSession(gesture)) this.edits.setGesture('idle');
    this.updateCursor();

    if (gesture.type === 'box') {
      const inside = movedPastTolerance(gesture.startClient, end) ? this.itemsInBox(gesture.start, gesture.end) : [];
      this.edits.select(gesture.additive ? [...new Set([...this.read.ui.selection, ...inside])] : inside);
    }
  }

  /** Double-click on empty space adds an item, as long as neither click was part of a drag. */
  private onDoubleClick(event: MouseEvent) {
    const layout = this.plotLayout();
    const step = this.read.step();
    if (!layout || !step.items || !this.lastUpWasClick) return;
    // The first click of this double-click finished cropping: that's all it does.
    if (performance.now() - this.cropEndedAt < CROP_END_GRACE_MS) return;
    const shape = this.shapeAt(event);
    const kind = shape?.getAttr('kind');
    if (kind === 'crop') return this.edits.stopCropping();
    if (kind === 'item') {
      const id = shape!.getAttr('itemId') as number;
      // A peak: suggest assignments. An image opens the crop; text and structures open their settings.
      if (step.items === 'points') this.edits.openAssignments(id);
      if (step.items === 'markup') {
        if (findMarkup(this.read, id)?.kind === 'image') this.edits.startCrop(id);
        else this.edits.editMarkup(id);
      }
      return;
    }
    const at = this.worldPointer(event);
    this.edits.addItemAt(viewToPlot(layout, at.x, at.y));
  }

  /**
   * Scrolling pans and pinching zooms, as in most canvas software. A trackpad pinch arrives
   * as a wheel event with ctrlKey set, the same as Ctrl+wheel on a mouse.
   */
  private onWheel(event: WheelEvent) {
    event.preventDefault();
    if (!this.background.value) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.size.height : 1; // lines or pages -> pixels
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    if (event.ctrlKey || event.metaKey) {
      this.zoomBy(Math.exp(-clamp(dy, -50, 50) * 0.01), this.stage.getPointerPosition() ?? undefined);
      return;
    }
    const [panX, panY] = event.shiftKey && !dx ? [dy, 0] : [dx, dy];
    this.setCamera(this.camera.scale, this.camera.view.x - panX, this.camera.view.y - panY);
  }

  private onKeyDown(event: KeyboardEvent) {
    const target = event.target as HTMLElement;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName) || document.querySelector('dialog[open]')) return;

    if (event.code === 'Space') {
      // Only take Space while the pointer is over the canvas, so it still presses buttons elsewhere.
      if (this.hover.value && this.background.value) {
        event.preventDefault();
        (document.activeElement as HTMLElement | null)?.blur?.();
        this.setSpace(true);
      }
      return;
    }
    if (event.key === 'Shift') this.pointer.setShift(true);
    if (this.gesture.value?.type === 'grab') {
      if (event.key === 'Enter') { event.preventDefault(); this.endGrab(true); }
      if (event.key === 'Escape') { event.preventDefault(); this.endGrab(false); }
      return;
    }
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === 'g') this.startGrab();
    if (key === 't' && this.read.step().items === 'markup') {
      const layout = this.plotLayout();
      if (!layout) return;
      event.preventDefault();
      const at = this.camera.toWorld(this.lastPointer ?? this.viewCentre());
      this.edits.addItemAt(viewToPlot(layout, at.x, at.y));
    }
    if (key === '+' || key === '=') this.zoomBy(1.25);
    if (key === '-' || key === '_') this.zoomBy(0.8);
    if (key === '0') this.fit();
    // Arrows belong to whatever has focus (a button, a list): only nudge when nothing does.
    if (isArrow(event.key) && (target === document.body || this.elements.host.contains(target))) this.nudge(event);
  }

  private nudge(event: KeyboardEvent) {
    const background = this.background.value;
    if (!background || this.gesture.value) return;
    const [screenX, screenY] = this.nudger.step(event);
    const dx = this.camera.px(screenX);
    const dy = this.camera.px(screenY);
    const step = this.read.step();
    const { ui } = this.read;

    if (step.canvas === 'scan') {
      const key = ui.activeCorner;
      const corners = this.read.session.corners;
      if (!key || !corners) return;
      const { width, height } = this.imageSize();
      const corner = { x: clamp(corners[key].x + dx, 0, width), y: clamp(corners[key].y + dy, 0, height) };
      this.edits.moveCorner(key, corner);
      this.magnify(corner);
    } else if (step.axis) {
      const tick = ui.activeTick;
      const layout = background.layout!;
      const axis = step.axis;
      if (!tick || tick.axis !== axis || (axis === 'x' ? !dx : !dy)) return;
      const limit = this.read.settings.marginPercent / 100;
      const current = this.read.session.axes[axis].ticks[tick.index].pos;
      const pos = clamp(current + (axis === 'x' ? dx / layout.plot.w : -dy / layout.plot.h), -limit, 1 + limit);
      this.edits.moveTick(axis, tick.index, pos);
      this.magnify(axis === 'x' ? plotToView(layout, pos, 0) : plotToView(layout, 0, pos));
    } else if (step.items && ui.selection.length) {
      const { plot } = background.layout!;
      this.edits.moveItems(this.edits.selectedPositions(), dx / plot.w, -dy / plot.h);
    } else {
      return;
    }
    event.preventDefault();
    if (this.read.ui.gesture !== 'nudge') this.edits.setGesture('nudge');
    this.nudger.moved();
  }

  /** G: the selection follows the pointer until a click or Enter drops it, or Esc cancels. */
  private startGrab() {
    if (!this.background.value || !this.read.step().items || !this.read.ui.selection.length || this.gesture.value) return;
    this.nudger.settle();
    const screen = this.lastPointer ?? this.viewCentre();
    this.gesture.value = { type: 'grab', start: this.camera.toWorld(screen), origins: this.edits.selectedPositions() };
    this.edits.setGesture('grab');
    const bounds = this.elements.host.getBoundingClientRect();
    // The first move after G measures from wherever the mouse really is.
    this.pointer.start({ x: bounds.left + screen.x, y: bounds.top + screen.y }, true);
    this.updateCursor();
  }

  private endGrab(keep: boolean) {
    const gesture = this.gesture.value;
    if (gesture?.type !== 'grab') return;
    if (!keep) this.edits.moveItems(gesture.origins);
    this.gesture.value = null;
    this.pointer.stop();
    this.edits.setGesture('idle');
    this.updateCursor();
  }

  /** The browser let go of the locked cursor because Esc was pressed: Esc cancels a grab. */
  private onLockLost() {
    if (this.gesture.value?.type === 'grab') this.endGrab(false);
  }

  private setSpace(held: boolean) {
    if (this.spaceHeld === held) return;
    this.spaceHeld = held;
    this.updateCursor();
  }

  private magnify(at: XY) {
    const background = this.background.value;
    if (!background) return;
    const onRight = this.camera.toScreen(at).x > this.viewWidth() / 2;
    this.loupe.show(background.image, at, onRight, this.read.covered());
  }

  private updateCursor() {
    const gesture = this.gesture.value;
    const hover = this.hover.value;
    const corner = this.resizeCornerAt(hover);
    const cropEdge = gesture?.type === 'crop' ? gesture.edge : this.cropHandleAt(hover);
    let cursor = '';
    if (this.pointer.hidesCursor) cursor = 'none'; // precision: watch the point and the magnifier instead
    else if (gesture?.type === 'grab') cursor = 'move';
    else if (cropEdge && this.read.ui.cropping !== null) cursor = CROP_CURSORS[cropEdge];
    else if (gesture?.type === 'resize' || corner) {
      const key = gesture?.type === 'resize' ? (gesture.signX === gesture.signY ? 'tl' : 'tr') : corner;
      cursor = key === 'tl' || key === 'br' ? 'nwse-resize' : 'nesw-resize';
    } else if (this.spaceHeld) cursor = 'grab';
    else if (this.read.step().items) cursor = 'crosshair';
    this.elements.host.style.cursor = cursor;
  }

  /** The resize handle under a screen point, if any; worked out from positions, not pixels. */
  private resizeCornerAt(screen: XY | null) {
    if (this.read.step().items !== 'markup' || this.read.ui.selection.length !== 1 || !screen) return null;
    const at = this.camera.toWorld(screen);
    const reach = this.camera.px(8);
    return this.handles.resizeCorners.find(({ x, y }) => Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= reach)?.corner ?? null;
  }

  /** The crop handle (or 'move', inside the crop) under a screen point. */
  private cropHandleAt(screen: XY | null): CropEdge | 'move' | null {
    const frame = this.handles.cropFrame;
    if (!frame || !screen || this.read.ui.cropping === null) return null;
    const at = this.camera.toWorld(screen);
    const reach = this.camera.px(8);
    const corners = (['tl', 't', 'tr', 'r', 'br', 'b', 'bl', 'l'] as const).map((edge) => ({
      edge,
      x: frame.x + (edge.includes('l') ? 0 : edge.includes('r') ? frame.width : frame.width / 2),
      y: frame.y + (edge.includes('t') ? 0 : edge.includes('b') ? frame.height : frame.height / 2),
    }));
    const near = corners.find(({ x, y }) => Math.max(Math.abs(x - at.x), Math.abs(y - at.y)) <= reach);
    if (near) return near.edge;
    const inside = at.x >= frame.x && at.x <= frame.x + frame.width && at.y >= frame.y && at.y <= frame.y + frame.height;
    return inside ? 'move' : null;
  }

  private itemsInBox(a: XY, b: XY): number[] {
    const layout = this.plotLayout();
    if (!layout) return [];
    const [left, right] = [Math.min(a.x, b.x), Math.max(a.x, b.x)];
    const [top, bottom] = [Math.min(a.y, b.y), Math.max(a.y, b.y)];
    const markup = this.read.step().items === 'markup';
    return this.read.items()
      .filter((item) => {
        const { x, y } = markup ? this.markupCentre(item.id, layout) : plotToView(layout, item.u, item.v);
        return x >= left && x <= right && y >= top && y <= bottom;
      })
      .map((item) => item.id);
  }

  private markupCentre(id: number, layout: PlotLayout): XY {
    const item = findMarkup(this.read, id);
    if (!item) return { x: NaN, y: NaN };
    const node = markupNode(item as Parameters<typeof markupNode>[0], layout);
    const box = node.getClientRect();
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  }
}
