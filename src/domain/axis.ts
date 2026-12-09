// Axis calibration: turning a position along an axis into a value, and back.
//
// The user places ticks on each axis and types the value printed at each one.
// A tick's `pos` is its plot coordinate along the axis (u for the horizontal axis,
// v for the vertical axis), from 0 at one end of the frame to 1 at the other.
//
// Three scales, chosen by the user (there is no default, so no axis is calibrated
// on a scale nobody picked):
//   linear     value = a + b * pos          set by the two outer ticks
//   log        log10(value) = a + b * pos   set by the two outer ticks
//   piecewise  straight segments between three ticks; the middle tick is the break point.
//              Many IR spectra change scale at 2000 cm-1, which is neither linear nor log.
//
// For linear and log scales the middle tick is a check tick (unless turned off in
// Settings): it plays no part in the fit, but how far it lands from where the chosen
// scale predicts shows whether the scale was the right choice.

import type { ScaleId, Tick } from './types';

export const SCALE_OPTIONS: readonly { id: ScaleId; label: string }[] = [
  { id: 'linear', label: 'Linear' },
  { id: 'log', label: 'Logarithmic' },
  { id: 'piecewise', label: 'Piecewise linear' },
];

export const isScale = (id: unknown): id is ScaleId => SCALE_OPTIONS.some((option) => option.id === id);

/** An axis that can't be used yet, and why. */
export interface AxisProblem { ok: false; message: string }

/** A calibrated axis: positions (0..1 along the axis) to values and back. */
export interface AxisModel {
  ok: true;
  kind: ScaleId;
  /** How far the check tick sits from where the model puts it, as a fraction of the axis (0 without one). */
  error: number;
  /** The value at the break, for a piecewise axis. */
  breakValue?: number;
  toValue(pos: number): number;
  toPos(value: number): number;
  message: string;
}

export type AxisFit = AxisModel | AxisProblem;

interface NumericTick { pos: number; value: number }

/** Whether the middle tick is used: as the break point (piecewise) or as a check tick. */
export const usesMiddleTick = (scale: ScaleId | null, checkTick: boolean) =>
  scale === 'piecewise' || (checkTick && (scale === 'linear' || scale === 'log'));

/** Fit an axis model to its ticks. */
export function fitAxis(allTicks: readonly Tick[], scale: ScaleId | null, { checkTick = true } = {}): AxisFit {
  if (!isScale(scale)) return { ok: false, message: 'Choose the scale printed on this axis.' };
  const ticks = usesMiddleTick(scale, checkTick) ? allTicks : [allTicks[0], allTicks[2]];
  const problem = findProblem(ticks);
  if (problem) return { ok: false, message: problem };

  const sorted = ticks
    .map((tick) => ({ pos: tick.pos, value: Number(tick.value) }))
    .sort((a, b) => a.pos - b.pos);

  if (scale === 'piecewise') return piecewiseModel(sorted);
  if (scale === 'linear') return fitLine(sorted, 'linear', (value) => value, (y) => y);
  if (sorted.some((tick) => tick.value <= 0)) {
    return { ok: false, message: 'A log scale needs every tick value above zero.' };
  }
  return fitLine(sorted, 'log', Math.log10, (y) => 10 ** y);
}

/**
 * The straight line forward(value) = a + b * pos through the two outermost ticks.
 * Any tick in between is a check: its distance from the line, measured along the axis,
 * is the error.
 */
function fitLine(sorted: NumericTick[], kind: 'linear' | 'log', forward: (v: number) => number, inverse: (y: number) => number): AxisModel {
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const b = (forward(last.value) - forward(first.value)) / (last.pos - first.pos);
  const a = forward(first.value) - b * first.pos;

  const toPos = (value: number) => (forward(value) - a) / b;
  const checks = sorted.slice(1, -1);
  const error = Math.max(0, ...checks.map((tick) => Math.abs(toPos(tick.value) - tick.pos)));

  const name = kind === 'log' ? 'Logarithmic' : 'Linear';
  const message = checks.length
    ? `${name}. The check tick is ${percent(error)} of the axis off.`
    : `${name}, set by the two outer ticks (no check tick).`;
  return { ok: true, kind, error, toValue: (pos) => inverse(a + b * pos), toPos, message };
}

/** Straight lines between neighbouring ticks, extended past the outer ticks. */
function piecewiseModel(sorted: NumericTick[]): AxisModel {
  const [first, middle, last] = sorted;
  const interpolate = (from: NumericTick, to: NumericTick, key: 'pos' | 'value', value: number) => {
    const other = key === 'pos' ? 'value' : 'pos';
    return from[other] + ((value - from[key]) / (to[key] - from[key])) * (to[other] - from[other]);
  };

  const toValue = (pos: number) => (pos < middle.pos
    ? interpolate(first, middle, 'pos', pos)
    : interpolate(middle, last, 'pos', pos));

  // Values run monotonically along the axis, so the side of the break a value falls on
  // tells us which segment it belongs to.
  const toPos = (value: number) => ((value - middle.value) * (first.value - middle.value) > 0
    ? interpolate(first, middle, 'value', value)
    : interpolate(middle, last, 'value', value));

  return {
    ok: true,
    kind: 'piecewise',
    breakValue: middle.value,
    error: 0,
    toValue,
    toPos,
    message: `Piecewise linear, break at ${formatNumber(middle.value)}.`,
  };
}

function findProblem(ticks: readonly Tick[]): string | null {
  const values = ticks.map((tick) => tick.value);
  if (values.some((value) => value === null || value === '' || !Number.isFinite(Number(value)))) {
    return ticks.length === 2 ? 'Enter a value for both outer ticks.' : 'Enter a value for each tick.';
  }
  const unique = (list: number[]) => new Set(list).size === list.length;
  if (!unique(values.map(Number))) return 'Each tick needs a different value.';

  const positions = ticks.map((tick) => tick.pos).sort((a, b) => a - b);
  if (positions.some((pos, i) => i > 0 && pos - positions[i - 1] < 0.02)) {
    return 'Spread the ticks out along the axis.';
  }
  return null;
}

/** A fraction as a percentage, with more decimals when it is small: 0.004 -> "0.40%". */
export const percent = (fraction: number) => `${(fraction * 100).toFixed(fraction < 0.01 ? 2 : 1)}%`;
const formatNumber = (value: number) => Number(value.toPrecision(6)).toString();

/** A check tick further off than this (% of the axis length) gets a poor-fit warning. */
export const WARN_PERCENT = 1.5;

/** A warning when an axis' check tick is off by more than WARN_PERCENT, else ''. */
export function fitWarning(model: AxisFit): string {
  if (!model.ok || model.error * 100 <= WARN_PERCENT) return '';
  return `The check tick is ${percent(model.error)} of the axis away from where a ${model.kind === 'log' ? 'log' : 'linear'} scale puts it. `
    + 'The scale may be the wrong choice (piecewise if the label spacing changes partway, often at 2000 cm⁻¹), or a tick may be misplaced or mistyped.';
}
