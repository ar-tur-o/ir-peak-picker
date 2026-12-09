// The magnifier: an enlarged view of the handle being dragged or nudged, centred on the
// handle rather than the pointer, in the bottom corner of the view away from it.

import { LAYOUT } from '../config/layout';
import type { XY } from '../domain/types';
import type { Covered } from './context';
import { PLOT_COLORS } from '../render/colors';

export class Loupe {
  constructor(private readonly canvas: HTMLCanvasElement, private readonly onShowing: (showing: boolean) => void) {
    canvas.width = canvas.height = LAYOUT.loupe.size;
  }

  /**
   * Show `image` around `at` (image pixels). `onRight`: the handle is in the right half of the view,
   * so the loupe goes bottom left; otherwise bottom right. Both keep clear of the sidebar (`covered`).
   */
  show(image: CanvasImageSource, at: XY, onRight: boolean, covered: Covered) {
    const { canvas } = this;
    const size = canvas.width;
    const half = size / LAYOUT.loupe.zoom / 2;
    const context = canvas.getContext('2d')!;
    context.imageSmoothingEnabled = false;
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    context.drawImage(image, at.x - half, at.y - half, half * 2, half * 2, 0, 0, size, size);
    context.strokeStyle = PLOT_COLORS.active;
    context.lineWidth = 1;
    context.beginPath();
    context.moveTo(size / 2, 0); context.lineTo(size / 2, size);
    context.moveTo(0, size / 2); context.lineTo(size, size / 2);
    context.stroke();

    canvas.style.left = onRight ? 'var(--float-gap)' : '';
    canvas.style.right = onRight ? '' : `calc(${covered.right}px + var(--float-gap))`;
    canvas.style.bottom = `calc(${covered.bottom}px + var(--float-gap))`;
    if (canvas.hidden) {
      canvas.hidden = false;
      this.onShowing(true);
    }
  }

  hide() {
    if (this.canvas.hidden) return;
    this.canvas.hidden = true;
    this.onShowing(false);
  }
}
