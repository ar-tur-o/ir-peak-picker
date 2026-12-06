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

const { lusolve } = window.math;

/**
 * Solve for the homography H that maps four `from` points onto four `to` points.
 * Each pair (x, y) -> (X, Y) gives two linear equations in the unknowns h0..h7 (h8 = 1):
 *   X = (h0 x + h1 y + h2) / (h6 x + h7 y + 1)
 *   Y = (h3 x + h4 y + h5) / (h6 x + h7 y + 1)
 * Throws if the points are degenerate (e.g. three of them on one line).
 */
export function solveHomography(from, to) {
  const A = [];
  const b = [];
  from.forEach(([x, y], i) => {
    const [X, Y] = to[i];
    A.push([x, y, 1, 0, 0, 0, -x * X, -y * X]);
    b.push(X);
    A.push([0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(Y);
  });
  const h = lusolve(A, b).map((row) => row[0]);
  if (h.some((value) => !Number.isFinite(value))) throw new Error('Degenerate frame');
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
export function frameProblem(corners) {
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
export function applyHomography(H, x, y) {
  const w = H[2][0] * x + H[2][1] * y + H[2][2];
  return [
    (H[0][0] * x + H[0][1] * y + H[0][2]) / w,
    (H[1][0] * x + H[1][1] * y + H[1][2]) / w,
  ];
}

/** The homography from plot space (unit square, v up) to image pixels. */
export function plotToImageTransform(corners) {
  const plotCorners = [[0, 1], [1, 1], [1, 0], [0, 0]];
  const imageCorners = [corners.tl, corners.tr, corners.br, corners.bl].map((p) => [p.x, p.y]);
  return solveHomography(plotCorners, imageCorners);
}

/**
 * Decide how big the straightened image is and where the plot sits inside it.
 * The plot keeps roughly the resolution it had in the scan (the average length of
 * opposite frame edges), capped so the longest side is at most `maxSide` pixels.
 */
export function rectifiedLayout(corners, marginFraction, maxSide = 2400) {
  const { tl, tr, br, bl } = corners;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  let plotWidth = (distance(tl, tr) + distance(bl, br)) / 2;
  let plotHeight = (distance(tl, bl) + distance(tr, br)) / 2;

  const total = (size) => size * (1 + 2 * marginFraction);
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
export function plotToView(layout, u, v) {
  const { plot } = layout;
  return { x: plot.x + u * plot.w, y: plot.y + (1 - v) * plot.h };
}

/** View pixels -> plot (u, v). */
export function viewToPlot(layout, x, y) {
  const { plot } = layout;
  return { u: (x - plot.x) / plot.w, v: 1 - (y - plot.y) / plot.h };
}

/**
 * Render the straightened image. For every output pixel we ask "where did this come
 * from in the scan?" (view -> plot -> image) and sample the scan there. Working
 * backwards like this leaves no holes in the output.
 * Pixels that fall outside the scan stay transparent.
 */
export function rectifyImage(sourceImage, corners, layout) {
  const H = plotToImageTransform(corners);
  const source = readPixels(sourceImage);

  const output = document.createElement('canvas');
  output.width = layout.width;
  output.height = layout.height;
  const context = output.getContext('2d');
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

function readPixels(image) {
  const canvas = document.createElement('canvas');
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const context = canvas.getContext('2d');
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

/** Blend the four scan pixels around (x, y), weighted by distance. */
function sampleBilinear(source, x, y, out, offset) {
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
