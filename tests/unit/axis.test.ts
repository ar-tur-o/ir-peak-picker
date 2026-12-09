import { describe, expect, it } from 'vitest';
import { fitAxis, fitWarning, usesMiddleTick, type AxisModel } from '../../src/domain/axis';
import type { Tick } from '../../src/domain/types';

const ticks = (...pairs: [number, number | null][]): Tick[] => pairs.map(([pos, value]) => ({ pos, value }));
const model = (fit: ReturnType<typeof fitAxis>): AxisModel => {
  if (!fit.ok) throw new Error(fit.message);
  return fit;
};

describe('fitAxis', () => {
  it('asks for a scale before fitting', () => {
    expect(fitAxis(ticks([0, 0], [0.5, 50], [1, 100]), null)).toMatchObject({ ok: false });
  });

  it('fits a linear axis through the outer ticks and maps both ways', () => {
    const axis = model(fitAxis(ticks([0.1, 0], [0.5, 50], [0.9, 100]), 'linear'));
    expect(axis.toValue(0.5)).toBeCloseTo(50);
    expect(axis.toPos(75)).toBeCloseTo(0.7);
    expect(axis.error).toBeCloseTo(0);
  });

  it('measures how far the check tick is off the line', () => {
    const axis = model(fitAxis(ticks([0, 0], [0.6, 50], [1, 100]), 'linear'));
    expect(axis.error).toBeCloseTo(0.1);
    expect(fitWarning(axis)).toMatch(/check tick/);
  });

  it('ignores the middle tick of a linear axis when check ticks are off', () => {
    expect(usesMiddleTick('linear', false)).toBe(false);
    const axis = model(fitAxis(ticks([0, 0], [0.6, null], [1, 100]), 'linear', { checkTick: false }));
    expect(axis.toValue(0.5)).toBeCloseTo(50);
  });

  it('fits a log axis, and refuses values at or below zero', () => {
    const axis = model(fitAxis(ticks([0, 1], [0.5, 10], [1, 100]), 'log'));
    expect(axis.toValue(0.25)).toBeCloseTo(10 ** 0.5);
    expect(fitAxis(ticks([0, 0], [0.5, 10], [1, 100]), 'log')).toMatchObject({ ok: false });
  });

  it('breaks a piecewise axis at the middle tick (the usual 2000 cm⁻¹ change of spacing)', () => {
    const axis = model(fitAxis(ticks([0, 4000], [0.4, 2000], [1, 400]), 'piecewise'));
    expect(axis.toValue(0.2)).toBeCloseTo(3000);
    expect(axis.toValue(0.7)).toBeCloseTo(1200);
    expect(axis.toPos(1200)).toBeCloseTo(0.7);
    expect(axis.breakValue).toBe(2000);
  });
});
