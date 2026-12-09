// Drawing the straightened plot from the scan (see domain/geometry.ts for the maths).

import { applyHomography, plotToImageTransform, viewToPlot } from '../domain/geometry';
import type { Corners, PlotLayout } from '../domain/types';

/**
 * Render the straightened image. For every output pixel we ask "where did this come
 * from in the scan?" (view -> plot -> image) and sample the scan there. Working
 * backwards like this leaves no holes in the output.
 * Pixels that fall outside the scan stay transparent.
 */
export function rectifyImage(sourceImage: HTMLImageElement, corners: Corners, layout: PlotLayout): HTMLCanvasElement {
  const H = plotToImageTransform(corners);
  const source = readPixels(sourceImage);

  const output = document.createElement('canvas');
  output.width = layout.width;
  output.height = layout.height;
  const context = output.getContext('2d')!;
  const result = context.createImageData(layout.width, layout.height);

  for (let y = 0; y < layout.height; y++) {
    for (let x = 0; x < layout.width; x++) {
      // Sample at pixel centres.
      const { u, v } = viewToPlot(layout, x + 0.5, y + 0.5);
      const [sx, sy] = applyHomography(H, u, v);
      sampleBilinear(source, sx - 0.5, sy - 0.5, result.data, (y * layout.width + x) * 4);
    }
  }

  context.putImageData(result, 0, 0);
  return output;
}

function readPixels(image: HTMLImageElement): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Blend the four scan pixels around (x, y), weighted by distance. */
function sampleBilinear(source: ImageData, x: number, y: number, out: Uint8ClampedArray, offset: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  if (x0 < 0 || y0 < 0 || x0 >= source.width - 1 || y0 >= source.height - 1) return;

  const fx = x - x0;
  const fy = y - y0;
  const row = source.width * 4;
  const topLeft = (y0 * source.width + x0) * 4;
  const topRight = topLeft + 4;
  const bottomLeft = topLeft + row;
  const bottomRight = bottomLeft + 4;
  const d = source.data;

  for (let channel = 0; channel < 4; channel++) {
    const top = d[topLeft + channel] * (1 - fx) + d[topRight + channel] * fx;
    const bottom = d[bottomLeft + channel] * (1 - fx) + d[bottomRight + channel] * fx;
    out[offset + channel] = top * (1 - fy) + bottom * fy;
  }
}
