// The camera: how far the canvas is zoomed and panned. Screen pixels = world pixels × scale + offset,
// where world pixels are the scan's (Frame) or the straightened plot's (later steps).

import type Konva from 'konva';
import { reactive } from 'vue';
import { clamp } from '../domain/geometry';
import type { XY } from '../domain/types';

export const ZOOM_LIMITS = { min: 0.02, max: 40 } as const;

export class Camera {
  /** Reactive, so whatever is drawn at a size that depends on the zoom redraws when it changes. */
  readonly view = reactive({ scale: 1, x: 0, y: 0 });

  constructor(private readonly layers: readonly Konva.Layer[], private readonly onChange: (scale: number) => void) {}

  get scale() { return this.view.scale; }
  get position(): XY { return { x: this.view.x, y: this.view.y }; }

  set(scale: number, x: number, y: number) {
    Object.assign(this.view, { scale, x, y });
    for (const layer of this.layers) {
      layer.scale({ x: scale, y: scale });
      layer.position({ x, y });
    }
    this.onChange(scale);
  }

  /** Zoom by a factor, keeping the screen point `around` where it is. */
  zoomAround(factor: number, around: XY) {
    const old = this.view.scale;
    const scale = clamp(old * factor, ZOOM_LIMITS.min, ZOOM_LIMITS.max);
    const anchor = this.toWorld(around);
    this.set(scale, around.x - anchor.x * scale, around.y - anchor.y * scale);
  }

  panBy(dx: number, dy: number) {
    this.set(this.view.scale, this.view.x + dx, this.view.y + dy);
  }

  /** Screen pixels -> world pixels. */
  toWorld({ x, y }: XY): XY {
    return { x: (x - this.view.x) / this.view.scale, y: (y - this.view.y) / this.view.scale };
  }

  /** World pixels -> screen pixels. */
  toScreen({ x, y }: XY): XY {
    return { x: x * this.view.scale + this.view.x, y: y * this.view.scale + this.view.y };
  }

  /** A size in screen pixels, in world pixels: markers drawn with it look the same at any zoom. */
  px(screenPixels: number) {
    return screenPixels / this.view.scale;
  }
}
