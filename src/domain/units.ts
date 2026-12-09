import type { AxisId, XUnitId, YUnitId } from './types';

export interface Unit<Id extends string = string> {
  id: Id;
  /** As shown in the app. */
  label: string;
  /** Plain ASCII, for CSV files that spreadsheets read. */
  ascii: string;
  quantity: string;
}

export const X_UNITS: readonly Unit<XUnitId>[] = [
  { id: 'cm-1', label: 'cm⁻¹', ascii: 'cm^-1', quantity: 'Wavenumber' },
  { id: 'um', label: 'µm', ascii: 'um', quantity: 'Wavelength' },
];

export const Y_UNITS: readonly Unit<YUnitId>[] = [
  { id: 'pctT', label: '%T', ascii: '%T', quantity: 'Transmittance' },
  { id: 'T', label: 'T (0–1)', ascii: 'T', quantity: 'Transmittance' },
  { id: 'A', label: 'A', ascii: 'A', quantity: 'Absorbance' },
];

export function unitFor(axis: AxisId, id: string): Unit {
  const units: readonly Unit[] = axis === 'x' ? X_UNITS : Y_UNITS;
  return units.find((unit) => unit.id === id) ?? units[0];
}

export const isXUnit = (id: unknown): id is XUnitId => X_UNITS.some((unit) => unit.id === id);
export const isYUnit = (id: unknown): id is YUnitId => Y_UNITS.some((unit) => unit.id === id);

/** A wavenumber in cm⁻¹, whichever x unit the axis uses. */
export const toWavenumber = (value: number, unit: string) => (unit === 'um' ? 10000 / value : value);
