import { describe, expect, it } from 'vitest';
import { applyHomography, frameProblem, plotToView, rectifiedLayout, solveHomography, viewToPlot } from '../../src/domain/geometry';
import { solveLinear } from '../../src/domain/linear';
import type { Corners } from '../../src/domain/types';

describe('solveLinear', () => {
  it('solves a system that needs pivoting', () => {
    // The first pivot is zero, so this fails without row swaps.
    const x = solveLinear([[0, 2, 1], [1, 1, 1], [2, 1, 0]], [7, 6, 4]);
    expect(x).not.toBeNull();
    expect(x![0]).toBeCloseTo(1);
    expect(x![1]).toBeCloseTo(2);
    expect(x![2]).toBeCloseTo(3);
  });

  it('returns null for a singular system', () => {
    expect(solveLinear([[1, 2], [2, 4]], [3, 6])).toBeNull();
  });
});

describe('homography', () => {
  const square: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];

  it('maps the four corners exactly, including under perspective', () => {
    const quad: [number, number][] = [[10, 20], [410, 5], [450, 320], [-5, 300]];
    const H = solveHomography(square, quad);
    square.forEach(([x, y], i) => {
      const [px, py] = applyHomography(H, x, y);
      expect(px).toBeCloseTo(quad[i][0], 6);
      expect(py).toBeCloseTo(quad[i][1], 6);
    });
  });

  it('refuses a degenerate frame', () => {
    expect(() => solveHomography(square, [[0, 0], [0, 0], [0, 0], [0, 0]])).toThrow();
  });
});

describe('frameProblem', () => {
  const corners: Corners = { tl: { x: 0, y: 0 }, tr: { x: 100, y: 0 }, br: { x: 100, y: 80 }, bl: { x: 0, y: 80 } };

  it('accepts a plain rectangle', () => {
    expect(frameProblem(corners)).toBeNull();
  });

  it('reports a twisted frame', () => {
    expect(frameProblem({ ...corners, tl: corners.tr, tr: corners.tl })).toMatch(/twisted/);
  });

  it('reports a frame too small to use', () => {
    const tiny: Corners = { tl: { x: 0, y: 0 }, tr: { x: 5, y: 0 }, br: { x: 5, y: 5 }, bl: { x: 0, y: 5 } };
    expect(frameProblem(tiny)).toMatch(/too small/);
  });
});

describe('plot layout', () => {
  it('converts between plot fractions and view pixels both ways', () => {
    const corners: Corners = { tl: { x: 0, y: 0 }, tr: { x: 1200, y: 0 }, br: { x: 1200, y: 600 }, bl: { x: 0, y: 600 } };
    const layout = rectifiedLayout(corners, 0.1);
    const at = plotToView(layout, 0.25, 0.75);
    const back = viewToPlot(layout, at.x, at.y);
    expect(back.u).toBeCloseTo(0.25);
    expect(back.v).toBeCloseTo(0.75);
    // v runs up the plot: v = 0 is the bottom edge.
    expect(plotToView(layout, 0, 0).y).toBeGreaterThan(plotToView(layout, 0, 1).y);
  });
});
