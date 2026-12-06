// Axis calibration: turning a position along an axis into a value, and back.
//
// The user places ticks on each axis and types the value printed at each one.
// A tick's `pos` is its plot coordinate along the axis (u for the horizontal axis,
// v for the vertical axis), from 0 at one end of the frame to 1 at the other.
//
// Three scales, chosen by the user (there is no default, so no axis is calibrated
// on a scale nobody picked):
//   linear     value = a + b * pos                 (two ticks: the outer ones)
//   log        log10(value) = a + b * pos          (two ticks: the outer ones)
//   piecewise  straight segments between three ticks; the middle tick is the break point.
//              Many IR spectra change scale at 2000 cm-1, which is neither linear nor log.

const { lusolve, multiply, transpose } = window.math;

export const SCALE_OPTIONS = [
  { id: 'linear', label: 'Linear' },
  { id: 'log', label: 'Logarithmic' },
  { id: 'piecewise', label: 'Piecewise linear' },
];

/** Only the piecewise scale uses the middle tick (as its break point). */
export const usesMiddleTick = (scale) => scale === 'piecewise';

/**
 * Fit an axis model to its ticks.
 * Returns { ok: false, message } when the axis can't be used yet, otherwise
 * { ok: true, kind, error, toValue(pos), toPos(value), message }.
 * `error` is the worst tick's distance from where the model puts it, as a fraction of the axis.
 */
export function fitAxis(allTicks, scale) {
  if (!SCALE_OPTIONS.some((option) => option.id === scale)) {
    return { ok: false, message: 'Choose the scale printed on this axis.' };
  }
  const ticks = usesMiddleTick(scale) ? allTicks : [allTicks[0], allTicks[2]];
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
 * Least-squares fit of forward(value) = a + b * pos, solved with the normal equations
 * (AᵀA) [a b]ᵀ = Aᵀy. The error is measured back in position space.
 */
function fitLine(ticks, kind, forward, inverse) {
  const A = ticks.map((tick) => [1, tick.pos]);
  const y = ticks.map((tick) => forward(tick.value));
  const At = transpose(A);
  const [a, b] = lusolve(multiply(At, A), multiply(At, y)).map((row) => row[0]);

  const toPos = (value) => (forward(value) - a) / b;
  const error = Math.max(...ticks.map((tick) => Math.abs(toPos(tick.value) - tick.pos)));

  const message = `${kind === 'log' ? 'Logarithmic' : 'Linear'}, set by the two outer ticks.`;
  return { ok: true, kind, error, toValue: (pos) => inverse(a + b * pos), toPos, message };
}

/** Straight lines between neighbouring ticks, extended past the outer ticks. */
function piecewiseModel(sorted) {
  const [first, middle, last] = sorted;
  const interpolate = (from, to, key, value) => {
    const other = key === 'pos' ? 'value' : 'pos';
    return from[other] + ((value - from[key]) / (to[key] - from[key])) * (to[other] - from[other]);
  };

  const toValue = (pos) => (pos < middle.pos
    ? interpolate(first, middle, 'pos', pos)
    : interpolate(middle, last, 'pos', pos));

  // Values run monotonically along the axis, so the side of the break a value falls on
  // tells us which segment it belongs to.
  const toPos = (value) => ((value - middle.value) * (first.value - middle.value) > 0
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

function findProblem(ticks) {
  const values = ticks.map((tick) => tick.value);
  if (values.some((value) => value === null || value === '' || !Number.isFinite(Number(value)))) {
    return ticks.length === 2 ? 'Enter a value for both outer ticks.' : 'Enter a value for each tick.';
  }
  const unique = (list) => new Set(list).size === list.length;
  if (!unique(values.map(Number))) return 'Each tick needs a different value.';

  const positions = ticks.map((tick) => tick.pos).sort((a, b) => a - b);
  if (positions.some((pos, i) => i > 0 && pos - positions[i - 1] < 0.02)) {
    return 'Spread the ticks out along the axis.';
  }
  return null;
}

export const percent = (fraction) => `${(fraction * 100).toFixed(fraction < 0.01 ? 2 : 1)}%`;
const formatNumber = (value) => Number(value.toPrecision(6)).toString();
