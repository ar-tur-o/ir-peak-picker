// Perspective geometry: straightening a scanned plot.
//
// Three coordinate systems are used throughout the app:
//
//   image  Pixels of the original scan (x right, y down).
//   plot   Normalised plot coordinates. u = 0 on the left edge of the plot frame and 1 on
//          the right edge; v = 0 on the bottom edge and 1 on the top edge. Peaks are stored
//          in these coordinates, so they survive any change to the calibration.
//   view   Pixels of the straightened ("rectified") image: the plot rectangle plus a
//          margin on every side, so the axis labels outside the frame stay visible.
//
// The frame the user marks on the scan is any quadrilateral (a phone photo is rarely
// square-on). A homography, a 3x3 projective matrix, maps the unit square of plot space
// onto that quadrilateral exactly.

import { solveLinear } from './linear';
import type { Corners, PlotLayout, UV, XY } from './types';

export type Matrix3 = [[number, number, number], [number, number, number], [number, number, number]];
type Pair = readonly [number, number];

/**
 * Solve for the homography H that maps four `from` points onto four `to` points.
 * Each pair (x, y) -> (X, Y) gives two linear equations in the unknowns h0..h7 (h8 = 1):
 *   X = (h0 x + h1 y + h2) / (h6 x + h7 y + 1)
 *   Y = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
 * Throws if the points are degenerate (e.g. three of them on one line).
 */
export function solveHomography(from: readonly Pair[], to: readonly Pair[]): Matrix3 {
  const A: number[][] = [];
  const b: number[] = [];
  from.forEach(([x, y], i) => {
    const [X, Y] = to[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  });
  const h = solveLinear(A, b);
  if (!h || h.some((value) => !Number.isFinite(value))) throw new Error('Degenerate frame');
  return [
    [h[0], h[1], h[2]],
    [h[3], h[4], h[5]],
    [h[6], h[7], 1],
  ];
}

/**
 * Check that the four corners make a usable frame: a convex quadrilateral of some size,
 * with the corners in the right order. Returns a message, or null if it is fine.
 */
export function frameProblem(corners: Corners): string | null {
  const ring = [corners.tl, corners.tr, corners.br, corners.bl];
  const turns = ring.map((p, i) => {
    const q = ring[(i + 1) % 4];
    const r = ring[(i + 2) % 4];
    return (q.x - p.x) * (r.y - q.y) - (q.y - p.y) * (r.x - q.x);
  });
  // In image coordinates (y down) a clockwise tl -> tr -> br -> bl ring turns positive.
  if (turns.some((turn) => turn <= 0)) {
    return 'The frame is twisted or folded. Each handle should sit on its own corner of the plot.';
  }
  const area = turns.reduce((sum, turn) => sum + turn, 0) / 4;
  if (area < 400) return 'The frame is too small. Drag the handles to the corners of the plot.';
  return null;
}

/** Apply a homography to one point, including the perspective divide. */
export function applyHomography(H: Matrix3, x: number, y: number): [number, number] {
  const w = H[2][0] * x + H[2][1] * y + H[2][2];
  return [
    (H[0][0] * x + H[0][1] * y + H[0][2]) / w,
    (H[1][0] * x + H[1][1] * y + H[1][2]) / w,
  ];
}

/** The homography from plot space (unit square, v up) to image pixels. */
export function plotToImageTransform(corners: Corners): Matrix3 {
  const plotCorners: Pair[] = [[0, 1], [1, 1], [1, 0], [0, 0]];
  const imageCorners: Pair[] = [corners.tl, corners.tr, corners.br, corners.bl].map((p) => [p.x, p.y] as const);
  return solveHomography(plotCorners, imageCorners);
}

/**
 * Decide how big the straightened image is and where the plot sits inside it.
 * The plot keeps roughly the resolution it had in the scan (the average length of
 * opposite frame edges), capped so the longest side is at most `maxSide` pixels.
 */
export function rectifiedLayout(corners: Corners, marginFraction: number, maxSide = 2400): PlotLayout {
  const { tl, tr, br, bl } = corners;
  const distance = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
  let plotWidth = (distance(tl, tr) + distance(bl, br)) / 2;
  let plotHeight = (distance(tl, bl) + distance(tr, br)) / 2;

  const total = (size: number) => size * (1 + 2 * marginFraction);
  const shrink = Math.min(1, maxSide / Math.max(total(plotWidth), total(plotHeight)));
  plotWidth *= shrink;
  plotHeight *= shrink;

  return {
    width: Math.round(total(plotWidth)),
    height: Math.round(total(plotHeight)),
    plot: {
      x: plotWidth * marginFraction,
      y: plotHeight * marginFraction,
      w: plotWidth,
      h: plotHeight,
    },
  };
}

/** Plot (u, v) -> view pixels. */
export function plotToView(layout: PlotLayout, u: number, v: number): XY {
  const { plot } = layout;
  return { x: plot.x + u * plot.w, y: plot.y + (1 - v) * plot.h };
}

/** View pixels -> plot (u, v). */
export function viewToPlot(layout: PlotLayout, x: number, y: number): UV {
  const { plot } = layout;
  return { u: (x - plot.x) / plot.w, v: 1 - (y - plot.y) / plot.h };
}

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
