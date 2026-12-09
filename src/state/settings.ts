// The user's preferences, saved in the browser between visits.
//
// `settings` is a plain reactive object: the Settings dialog and the export options edit
// it directly with v-model, which is what it is for. Loading saved settings goes through
// migrateSettings(), which only lets through values of the right kind.

import { reactive } from 'vue';
import { COLUMN_KEYS, COLUMNS_OFF_BY_DEFAULT, type ColumnKey } from '../domain/export-text';
import { isScale } from '../domain/axis';
import { isXUnit, isYUnit } from '../domain/units';
import type { ScaleId, XUnitId, YUnitId } from '../domain/types';
import type { ImageOptions } from '../render/export-image';
import { LAYOUT } from '../config/layout';

export type ThemeSetting = 'device' | 'light' | 'dark';
export const THEMES: readonly { id: ThemeSetting; label: string }[] = [
  { id: 'device', label: 'Device' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' },
];

export interface Settings {
  /** Units and scales new spectra start with; null scale: the user picks each time. */
  xUnit: XUnitId;
  yUnit: YUnitId;
  xScale: ScaleId | null;
  yScale: ScaleId | null;
  /** Margin kept around the plot when it is straightened, as a % of the plot. */
  marginPercent: number;
  xDecimals: number;
  yDecimals: number;
  showLabels: boolean;
  /** Rulers and guides (Baseline, Peaks and Markup). Guides run through the cursor and the selected points. */
  showRulers: boolean;
  showGuides: boolean;
  showBaselineInPeaks: boolean;
  /** Text, images and structures, faintly, while picking peaks. */
  showMarkupInPeaks: boolean;
  /** Automatic intensity, as a share of the strongest peak's absorbance above the baseline. */
  strongPercent: number;
  weakPercent: number;
  /** Linear and log axes take a middle tick that checks the chosen scale. */
  checkTick: boolean;
  theme: ThemeSetting;
  sidebarWidth: number;
  sidebarOpen: boolean;
  /** The controls card on the canvas; null: shown unless the window is narrow. */
  showControls: boolean | null;
  /** Peak columns included in CSV and Markdown exports. */
  exportColumns: Record<ColumnKey, boolean>;
  /** What the exported image (PNG) shows. */
  exportImage: ImageOptions;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  xUnit: 'cm-1',
  yUnit: 'pctT',
  xScale: null,
  yScale: null,
  marginPercent: 12,
  xDecimals: 0,
  yDecimals: 1,
  showLabels: true,
  showRulers: true,
  showGuides: true,
  showBaselineInPeaks: true,
  showMarkupInPeaks: true,
  strongPercent: 50,
  weakPercent: 20,
  checkTick: true,
  theme: 'device',
  sidebarWidth: LAYOUT.sidebar.defaultWidth,
  sidebarOpen: true,
  showControls: null,
  exportColumns: Object.fromEntries(COLUMN_KEYS.map((key) => [key, !COLUMNS_OFF_BY_DEFAULT.includes(key)])) as Record<ColumnKey, boolean>,
  exportImage: { markers: true, peakLabels: true, labels: 'wavenumber', baseline: true, markup: true, scale: 2 },
} satisfies Settings);

export const defaultSettings = (): Settings => structuredClone(DEFAULT_SETTINGS) as Settings;

export const settings: Settings = reactive(defaultSettings());

type Saved = Record<string, unknown>;
const isRecord = (value: unknown): value is Saved => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Which saved values each setting accepts. */
const VALID: { [K in keyof Settings]: (value: unknown) => boolean } = {
  xUnit: isXUnit,
  yUnit: isYUnit,
  xScale: (value) => value === null || isScale(value),
  yScale: (value) => value === null || isScale(value),
  marginPercent: Number.isFinite,
  xDecimals: Number.isFinite,
  yDecimals: Number.isFinite,
  showLabels: (value) => typeof value === 'boolean',
  showRulers: (value) => typeof value === 'boolean',
  showGuides: (value) => typeof value === 'boolean',
  showBaselineInPeaks: (value) => typeof value === 'boolean',
  showMarkupInPeaks: (value) => typeof value === 'boolean',
  strongPercent: Number.isFinite,
  weakPercent: Number.isFinite,
  checkTick: (value) => typeof value === 'boolean',
  theme: (value) => THEMES.some((theme) => theme.id === value),
  sidebarWidth: Number.isFinite,
  sidebarOpen: (value) => typeof value === 'boolean',
  showControls: (value) => value === null || typeof value === 'boolean',
  exportColumns: isRecord,
  exportImage: isRecord,
};

/**
 * Settings as saved by any version of the app, brought up to date. Unknown keys are dropped,
 * values of the wrong kind fall back to their defaults, and nested defaults are merged so
 * options added in later versions get their defaults.
 */
export function migrateSettings(saved: unknown): Settings {
  const result = defaultSettings();
  if (!isRecord(saved)) return result;
  for (const key of Object.keys(VALID) as (keyof Settings)[]) {
    if (key in saved && VALID[key](saved[key])) (result as unknown as Saved)[key] = saved[key];
  }
  result.exportColumns = { ...DEFAULT_SETTINGS.exportColumns, ...pickBooleans(saved.exportColumns) };
  result.exportImage = { ...DEFAULT_SETTINGS.exportImage, ...(isRecord(saved.exportImage) ? saved.exportImage : {}) } as ImageOptions;

  // Labels used to be turned off with a "None" choice; now that's a checkbox.
  if ((result.exportImage.labels as string) === 'none') Object.assign(result.exportImage, { peakLabels: false, labels: 'wavenumber' });
  // Cursor and selection guides used to be two settings.
  if (saved.showCursorGuides === false && saved.showSelectionGuides === false) result.showGuides = false;
  // The default width grew to fit the Assignment column; a width left at the old default follows.
  if (saved.sidebarWidth === 400) result.sidebarWidth = DEFAULT_SETTINGS.sidebarWidth;
  return result;
}

function pickBooleans(value: unknown): Partial<Record<ColumnKey, boolean>> {
  if (!isRecord(value)) return {};
  return Object.fromEntries(COLUMN_KEYS.filter((key) => typeof value[key] === 'boolean').map((key) => [key, value[key]]));
}

/** Put loaded settings in place. */
export function applySettings(next: Settings) {
  Object.assign(settings, next);
}

export function resetSidebarWidth() {
  settings.sidebarWidth = DEFAULT_SETTINGS.sidebarWidth;
}
