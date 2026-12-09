// The baseline and peak intensity.
//
// The baseline is a line through anchor points in plot coordinates ({ u, v }). Between
// anchors it is straight; beyond the outer anchors it stays flat.
//
// A peak's strength is its height above the baseline in absorbance:
//   A = log10(T_baseline / T_peak)
// Absorbance, unlike %T, is proportional to the amount of absorber (Beer–Lambert), so a
// 10 %T dip near the top of the scale and one near the bottom are compared fairly.
// Intensity is then strong / medium / weak relative to the strongest peak in the spectrum.

import type { IntensityId, UV, WidthId } from './types';

export const INTENSITIES: readonly { id: IntensityId; label: string }[] = [
  { id: 's', label: 'strong' },
  { id: 'm', label: 'medium' },
  { id: 'w', label: 'weak' },
];

export const WIDTHS: readonly { id: WidthId; short: string; label: string }[] = [
  { id: 'broad', short: 'br', label: 'broad' },
  { id: 'medium', short: 'med', label: 'medium' },
  { id: 'sharp', short: 'sharp', label: 'sharp' },
];

/** The baseline sorted left to right, which is how it is drawn and interpolated. */
export const sortedAnchors = <T extends UV>(anchors: readonly T[]) => [...anchors].sort((a, b) => a.u - b.u);

/** Baseline height (plot v) at a horizontal position u, or null without a baseline. */
export function baselineAt(anchors: readonly UV[] | null | undefined, u: number): number | null {
  if (!anchors?.length) return null;
  const sorted = sortedAnchors(anchors);
  const last = sorted[sorted.length - 1];
  if (u <= sorted[0].u) return sorted[0].v;
  if (u >= last.u) return last.v;
  const right = sorted.findIndex((anchor) => anchor.u >= u);
  const a = sorted[right - 1];
  const b = sorted[right];
  return a.v + ((u - a.u) / (b.u - a.u)) * (b.v - a.v);
}

/** Convert a vertical-axis value to absorbance, whatever unit the axis is in. */
export function toAbsorbance(value: number, yUnit: string): number {
  if (yUnit === 'A') return value;
  const transmittance = yUnit === 'pctT' ? value / 100 : value;
  return -Math.log10(Math.max(transmittance, 1e-4)); // guard against 0 %T
}

export interface IntensityThresholds { strongPercent: number; weakPercent: number }

/** Class a peak by its strength as a fraction of the strongest peak. */
export function classifyIntensity(fraction: number, thresholds: IntensityThresholds): IntensityId | null {
  if (!(fraction > 0)) return null;
  if (fraction >= thresholds.strongPercent / 100) return 's';
  if (fraction < thresholds.weakPercent / 100) return 'w';
  return 'm';
}

export interface Descriptors {
  intensity: IntensityId | null;
  width: WidthId | '' | null;
  shoulder: boolean;
  split: boolean;
}

/** The descriptors of a peak in report order: intensity, width, then notes. e.g. ['s', 'br', 'sh'] */
export function descriptorList(row: Descriptors): string[] {
  const list: string[] = [];
  if (row.intensity) list.push(row.intensity);
  const width = WIDTHS.find((w) => w.id === row.width);
  if (width && width.id !== 'medium') list.push(width.short);
  if (row.shoulder) list.push('sh');
  if (row.split) list.push('split');
  return list;
}
