// The peak table: each peak's values and descriptors, as shown in the sidebar and exported.

import type { AxisModel } from './axis';
import { baselineAt, classifyIntensity, toAbsorbance, type IntensityThresholds } from './baseline';
import { assignmentById, assignmentGroup, assignmentLabel } from './assignments';
import type { Anchor, IntensityId, Peak, WidthId } from './types';

export interface SortOrder { key: 'x' | 'y'; dir: 'asc' | 'desc' }

export interface PeakRow {
  id: number;
  /** Position and height in axis units. */
  x: number;
  y: number;
  /** The baseline under the peak, in y-axis units (null without a baseline). */
  baseline: number | null;
  /** Absorbance above the baseline. */
  strength: number | null;
  /** The intensity the user chose, or '' for automatic. */
  intensityChoice: IntensityId | '';
  /** Worked out from the baseline, relative to the strongest peak. */
  autoIntensity: IntensityId | null;
  /** The choice if there is one, otherwise the automatic rating. */
  intensity: IntensityId | null;
  width: WidthId | '';
  shoulder: boolean;
  split: boolean;
  assignment: string | null;
  assignmentLabel: string;
  assignmentGroup: string;
  assignmentCompound: string;
}

export interface Calibration { x: AxisModel; y: AxisModel; yUnit: string }

/**
 * Peaks with their values and descriptors, in the chosen order.
 * Intensity is the user's choice if they made one, otherwise worked out from the
 * peak's absorbance above the baseline relative to the strongest peak.
 */
export function peakRows(
  points: readonly Peak[], baseline: readonly Anchor[] | null, calibration: Calibration,
  thresholds: IntensityThresholds, sort: SortOrder,
): PeakRow[] {
  const { x, y, yUnit } = calibration;
  const list = points.map((point): PeakRow => {
    const value = y.toValue(point.v);
    const baseV = baselineAt(baseline, point.u);
    const base = baseV === null ? null : y.toValue(baseV);
    const strength = base === null ? null : toAbsorbance(value, yUnit) - toAbsorbance(base, yUnit);
    return {
      id: point.id, x: x.toValue(point.u), y: value, baseline: base, strength,
      intensityChoice: point.intensity ?? '', autoIntensity: null, intensity: null,
      width: point.width ?? '', shoulder: !!point.shoulder, split: !!point.split,
      ...assignmentFields(point.assignment),
    };
  });

  const strongest = Math.max(0, ...list.map((row) => row.strength ?? 0));
  for (const row of list) {
    row.autoIntensity = strongest > 0 && row.strength !== null ? classifyIntensity(row.strength / strongest, thresholds) : null;
    row.intensity = row.intensityChoice || row.autoIntensity;
  }

  const { key, dir } = sort;
  return list.sort((a, b) => (a[key] - b[key]) * (dir === 'asc' ? 1 : -1));
}

/** A peak's assignment for the table and exports: its id, full label, and the label in two parts. */
function assignmentFields(id: string | null | undefined) {
  const entry = id ? assignmentById(id) : null;
  return {
    assignment: entry ? id! : null,
    assignmentLabel: entry ? assignmentLabel(entry) : '',
    assignmentGroup: entry ? assignmentGroup(entry) : '',
    assignmentCompound: entry ? entry.compound : '',
  };
}

export interface AnchorRow { id: number; x: number; y: number }

/** Baseline anchors with their values, highest x first. */
export function anchorRows(anchors: readonly Anchor[] | null, calibration: Calibration): AnchorRow[] {
  if (!anchors) return [];
  return anchors
    .map((anchor) => ({ id: anchor.id, x: calibration.x.toValue(anchor.u), y: calibration.y.toValue(anchor.v) }))
    .sort((a, b) => b.x - a.x);
}

/** A number with a fixed count of decimals, from a setting that may hold anything. */
export function formatFixed(value: number, decimals: unknown): string {
  const places = Math.min(6, Math.max(0, Math.round(Number(decimals) || 0)));
  return value.toFixed(places);
}
