// Shared state, defaults and saving between visits.
//
//   settings  The user's preferences. Saved in the browser.
//   session   The spectrum being worked on: image, frame, calibration and peaks.
//             Saved in the browser so closing the tab loses nothing.
//   ui        Short-lived state (selection, which tick is active). Never saved.

const { reactive, watch, toRaw } = window.Vue;
const storage = window.localforage.createInstance({ name: 'ir-peak-picker' });

export const STEPS = [
  { id: 'import', label: 'Import' },
  { id: 'frame', label: 'Frame' },
  { id: 'xaxis', label: 'X axis', axis: 'x' },
  { id: 'yaxis', label: 'Y axis', axis: 'y' },
  { id: 'baseline', label: 'Baseline' },
  { id: 'peaks', label: 'Peaks' },
  { id: 'markup', label: 'Markup' },
  { id: 'export', label: 'Export' },
];

export const stepIndex = (id) => STEPS.findIndex((step) => step.id === id);

export const X_UNITS = [
  { id: 'cm-1', label: 'cm⁻¹', ascii: 'cm^-1', quantity: 'Wavenumber' },
  { id: 'um', label: 'µm', ascii: 'um', quantity: 'Wavelength' },
];

export const Y_UNITS = [
  { id: 'pctT', label: '%T', ascii: '%T', quantity: 'Transmittance' },
  { id: 'T', label: 'T (0–1)', ascii: 'T', quantity: 'Transmittance' },
  { id: 'A', label: 'A', ascii: 'A', quantity: 'Absorbance' },
];

export const unitFor = (axis, id) => (axis === 'x' ? X_UNITS : Y_UNITS).find((unit) => unit.id === id);

export const DEFAULT_SETTINGS = {
  xUnit: 'cm-1',
  yUnit: 'pctT',
  xScale: null,           // default axis scales for new spectra; null means the user picks each time
  yScale: null,
  marginPercent: 12,
  xDecimals: 0,
  yDecimals: 1,
  showLabels: true,
  // Rulers and guides (Baseline and Peaks steps)
  showRulers: true,
  showGuides: true,         // through the cursor and the selected points
  showBaselineInPeaks: true,
  showMarkupInPeaks: true,  // your text, images and structures, faintly, while picking peaks
  // Automatic intensity, as a share of the strongest peak's absorbance above the baseline
  strongPercent: 50,
  weakPercent: 20,
  checkTick: true,        // linear and log axes take a middle tick that checks the chosen scale
  theme: 'device',          // 'device' (follow the system) | 'light' | 'dark'
  sidebarWidth: 460,
  sidebarOpen: true,
  showControls: null,       // the controls card on the canvas; null: shown unless the window is narrow
  // Peak columns included in CSV and Markdown exports
  exportColumns: { x: true, y: true, baseline: true, intensity: true, width: true, notes: true, assignment: true },
  // What the exported image (PNG) shows. labels: 'none' | 'wavenumber' | 'assignment'
  exportImage: { markers: true, peakLabels: true, labels: 'wavenumber', baseline: true, markup: true, scale: 2 },
};

export const settings = reactive({ ...DEFAULT_SETTINGS });

export const session = reactive(newSession());

export const ui = reactive({
  selection: [],        // ids of selected peaks (baseline anchors in Baseline, markup items in Markup)
  activeTick: null,     // { axis: 'x' | 'y', index } while a tick is being edited
  activeCorner: null,   // the frame corner last dragged: arrow keys nudge it
  magnifying: false,    // true while the loupe (magnifier) shows, so the controls card steps aside
  dragging: false,      // true while a handle, tick or peak is being dragged (or grabbed)
  grabbing: false,      // true while the selection follows the pointer after pressing G
  assignFor: null,      // id of the peak whose assignment menu is open
  cropping: null,       // id of the markup image whose crop is being edited
  zoom: 1,              // current canvas zoom (1 = one image pixel per screen pixel)
  storageAvailable: true,
  restored: false,      // true once a saved session has been loaded (or there was none)
  toast: '',
});

export function newSession() {
  return {
    step: 'import',
    image: null,        // { dataUrl, width, height, name }
    corners: null,      // { tl, tr, br, bl }, each { x, y } in image pixels
    axes: {
      x: { unit: settings?.xUnit ?? DEFAULT_SETTINGS.xUnit, scale: settings?.xScale ?? null, ticks: defaultTicks() },
      y: { unit: settings?.yUnit ?? DEFAULT_SETTINGS.yUnit, scale: settings?.yScale ?? null, ticks: defaultTicks() },
    },
    baseline: null,     // anchors { id, u, v } in plot coordinates, once the Baseline step is visited
    points: [],         // peaks: { id, u, v, intensity, width, shoulder, split, assignment }
    markup: [],         // text, images and structures drawn over the plot (see markup.js)
    nextId: 1,
    sort: { key: 'x', dir: 'desc' },
  };
}

function defaultTicks() {
  return [0.05, 0.5, 0.95].map((pos) => ({ pos, value: null }));
}

/** Start again with a new image. Settings are kept. */
export function resetSession() {
  Object.assign(session, newSession());
  ui.selection = [];
  ui.activeTick = null;
}

// ---------------------------------------------------------------------------
// Saving between visits (IndexedDB through localForage). Storage can be missing
// or full; the app keeps working either way.

export async function restoreSaved() {
  try {
    const savedSettings = await storage.getItem('settings');
    if (savedSettings) {
      // Keep only settings this version knows; nested defaults are merged so options
      // added in later versions get their defaults.
      for (const key of Object.keys(DEFAULT_SETTINGS)) if (key in savedSettings) settings[key] = savedSettings[key];
      settings.exportColumns = { ...DEFAULT_SETTINGS.exportColumns, ...savedSettings.exportColumns };
      settings.exportImage = { ...DEFAULT_SETTINGS.exportImage, ...savedSettings.exportImage };
      // Labels used to be turned off with a "None" choice; now that's a checkbox.
      if (settings.exportImage.labels === 'none') Object.assign(settings.exportImage, { peakLabels: false, labels: 'wavenumber' });
      if (savedSettings.showCursorGuides === false && savedSettings.showSelectionGuides === false) settings.showGuides = false;
      if (!X_UNITS.some((unit) => unit.id === settings.xUnit)) settings.xUnit = DEFAULT_SETTINGS.xUnit;
      // The default width grew to fit the Assignment column; a width left at the old default follows.
      if (savedSettings.sidebarWidth === 400) settings.sidebarWidth = DEFAULT_SETTINGS.sidebarWidth;
    }
    const savedSession = await storage.getItem('session');
    if (savedSession) {
      Object.assign(session, newSession(), savedSession);
      // Older versions had an automatic "detect" scale; it was removed, so those axes
      // need a scale chosen again.
      for (const axis of Object.values(session.axes)) if (axis.scale === 'auto') axis.scale = null;
      // nm was removed as an x unit; the same ticks in µm are a thousand times smaller.
      if (session.axes.x.unit === 'nm') {
        session.axes.x.unit = 'um';
        for (const tick of session.axes.x.ticks) if (tick.value !== null) tick.value /= 1000;
      }
    }
  } catch {
    ui.storageAvailable = false;
  }
  ui.restored = true;
}

export function startAutosave() {
  watch(settings, () => save('settings', settings), { deep: true });

  let timer = null;
  watch(session, () => {
    clearTimeout(timer);
    timer = setTimeout(() => save('session', session), 400);
  }, { deep: true });
}

async function save(key, value) {
  try {
    await storage.setItem(key, JSON.parse(JSON.stringify(toRaw(value))));
    ui.storageAvailable = true;
  } catch {
    ui.storageAvailable = false;
  }
}
