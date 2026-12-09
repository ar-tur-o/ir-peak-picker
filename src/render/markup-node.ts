// Konva shapes for markup items. The canvas and the image export both build their shapes
// here, so the export looks the same as the screen.

import Konva from 'konva';
import { plotToView } from '../domain/geometry';
import type { MarkupItem, PlotLayout } from '../domain/types';
import { pictureAt } from '../media/pictures';
import { rgba, SANS_FONT } from './colors';

export interface MarkupNodeOptions {
  /** Called once a picture that wasn't loaded yet has loaded. */
  onLoad?: () => void;
  opacity?: number;
  /**
   * Device pixels per view pixel: pictures are drawn from a downscaled copy with about that
   * many pixels. 0 (the image export) uses the full picture.
   */
  detail?: number;
}

/**
 * The Konva shape for one item, in view pixels (the straightened plot's pixels).
 * A picture that hasn't loaded yet is a placeholder box.
 */
export function markupNode(item: MarkupItem, layout: PlotLayout, { onLoad, opacity = 1, detail = 0 }: MarkupNodeOptions = {}): Konva.Shape {
  const { x, y } = plotToView(layout, item.u, item.v);
  const { plot } = layout;

  if (item.kind === 'text') {
    return new Konva.Text({
      x, y,
      text: item.text || ' ',
      fontSize: item.size * plot.h,
      fontFamily: SANS_FONT,
      lineHeight: 1.2,
      fill: item.color,
      opacity,
    });
  }

  // `crop` is the part of the picture shown, as fractions of it; `w` and `aspect` describe
  // that part, so a cropped item is laid out like any other.
  const crop = item.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const width = item.w * plot.w;
  const height = width * item.aspect;
  const image = pictureAt(item.src, (width / crop.w) * detail, onLoad);
  if (!image) {
    return new Konva.Rect({ x, y, width, height, stroke: '#adb5bd', dash: [6, 4], strokeScaleEnabled: false, opacity });
  }
  const attrs: Konva.ImageConfig = { x, y, width, height, image, opacity: (item.opacity ?? 1) * opacity, perfectDrawEnabled: false };
  if (item.crop) {
    const size = image as HTMLImageElement;
    const imageWidth = size.naturalWidth || size.width;
    const imageHeight = size.naturalHeight || size.height;
    attrs.crop = { x: crop.x * imageWidth, y: crop.y * imageHeight, width: crop.w * imageWidth, height: crop.h * imageHeight };
  }
  if (item.kind === 'structure' && item.background && item.backgroundOpacity > 0) {
    attrs.fill = rgba(item.background, item.backgroundOpacity);
  }
  return new Konva.Image(attrs);
}

/** The box an item covers, in view pixels. */
export function markupBox(item: MarkupItem, layout: PlotLayout) {
  return markupNode(item, layout).getClientRect(); // a detached shape: in view pixels
}
