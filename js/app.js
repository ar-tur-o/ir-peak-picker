// The app: steps, sidebar and keyboard, wired to the canvas and the shared state.
// The page's markup (index.html) is the Vue template for this component.

import {
  STEPS, stepIndex, X_UNITS, Y_UNITS, unitFor, settings, session, ui,
  resetSession, restoreSaved, startAutosave, DEFAULT_SETTINGS,
} from './store.js';
import { fitAxis, usesMiddleTick, percent, SCALE_OPTIONS } from './axis.js';
import { frameProblem, rectifiedLayout, rectifyImage } from './geometry.js';
import { History } from './history.js';
import { PlotCanvas } from './canvas.js';
import { toCSV, toMarkdown, toReport } from './export.js';
import { baselineAt, toAbsorbance, classifyIntensity, descriptorList, INTENSITIES, WIDTHS } from './baseline.js';
import { makeSampleSpectrum } from './sample.js';
import { suggestAssignments, assignmentById, assignmentLabel, assignmentGroup, formatBand, SOURCE } from './assignments.js';
import { MARKUP_COLORS, DEFAULT_TEXT, DEFAULT_PICTURE_WIDTH, DEFAULT_STRUCTURE_BACKGROUND, pictureFromFile, pictureFromSmiles } from './markup.js';
import { IMAGE_LAYERS, visibleLayers, renderLayer, renderPlotImage } from './export-image.js';

// A check tick further off than this (% of the axis length) gets a poor-fit warning.
const WARN_PERCENT = 1.5;

// Matches --float-gap in app.css: the space around every floating card.
const FLOAT_GAP = 8;
const THEMES = [{ id: 'device', label: 'Device' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];
// The controls card on the canvas: what each step's canvas responds to.
// In the second column, [Key] is drawn as a key cap and · separates alternatives.
const MOD = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
const VIEW_CONTROLS = [
  ['Zoom', `[${MOD}]+scroll · pinch · [+] [−]`],
  ['Pan', 'Scroll · [Space]+drag'],
  ['Fit to view', '[0]'],
  ['Undo / redo', `[${MOD}+Z] · [${MOD}+Shift+Z]`],
];
const SELECT_CONTROLS = [
  ['Select', 'Click · Shift+click · drag a box'],
  ['Move', 'Drag · [G], then click'],
  ['Nudge', '[←] [↑] [→] [↓]'],
  ['Delete', '[Delete]'],
];
// Every step with a canvas: Shift slows dragging, grabbing and nudging to a quarter (see PRECISION in canvas.js).
const PRECISION_CONTROLS = [['Fine control', 'Hold [Shift]']];
const CONTROLS = {
  frame: [['Move a corner', 'Drag its handle'], ['Nudge it', '[←] [↑] [→] [↓]']],
  xaxis: [['Place a tick', 'Drag its line'], ['Nudge it', '[←] [→]']],
  yaxis: [['Place a tick', 'Drag its line'], ['Nudge it', '[↑] [↓]']],
  baseline: [['Add an anchor', 'Double-click'], ...SELECT_CONTROLS],
  peaks: [['Add a peak', 'Double-click'], ['Assignments', 'Double-click a peak'], ...SELECT_CONTROLS],
  markup: [
    ['Add text', 'Double-click · [T]'], ['Paste a picture', `[${MOD}+V]`], ['Edit or crop', 'Double-click an item'],
    ['Resize', 'Drag a corner'], ...SELECT_CONTROLS,
  ],
};
/** '[Space]+drag' as parts: { key: 'Space' }, { text: '+drag' }. */
const controlParts = (how) => how.split(/(\[[^\]]+\])/).filter(Boolean)
  .map((part) => (part.startsWith('[') ? { key: part.slice(1, -1) } : { text: part }));

const { createApp, computed, ref, reactive, watch, onMounted, nextTick } = window.Vue;

const App = {
  setup() {
    // Template refs
    const canvasHost = ref(null);
    const loupe = ref(null);
    const assignMenuEl = ref(null);
    const fileInput = ref(null);
    const settingsDialog = ref(null);

    const dragOver = ref(false);
    const busy = ref('');
    const exportFormat = ref('csv');      // 'csv' | 'md' | 'report' | 'png'
    const canDownload = ref(!window.claude); // outside Claude a plain link download works

    let plotCanvas = null;
    let sourceImage = null; // the scan, as an <img>
    let rectified = null;   // { key, layout, canvas } – the straightened plot, cached

    // -----------------------------------------------------------------------
    // Undo / redo: one history each for the frame, each axis, the baseline and the peaks.

    const histories = {
      frame: new History({ read: () => JSON.stringify(session.corners), write: (json) => { session.corners = JSON.parse(json); } }),
      x: new History({ read: () => JSON.stringify(session.axes.x), write: (json) => { session.axes.x = JSON.parse(json); } }),
      y: new History({ read: () => JSON.stringify(session.axes.y), write: (json) => { session.axes.y = JSON.parse(json); } }),
      baseline: new History({ read: () => JSON.stringify(session.baseline), write: (json) => { session.baseline = JSON.parse(json); } }),
      peaks: new History({ read: () => JSON.stringify(session.points), write: (json) => restoreItems('points', json) }),
      markup: new History({ read: () => JSON.stringify(session.markup), write: (json) => restoreItems('markup', json) }),
    };

    function restoreItems(key, json) {
      session[key] = JSON.parse(json);
      const ids = new Set(session[key].map((item) => item.id));
      ui.selection = ui.selection.filter((id) => ids.has(id));
    }

    const activeHistory = computed(() => ({
      frame: histories.frame, xaxis: histories.x, yaxis: histories.y,
      baseline: histories.baseline, peaks: histories.peaks, markup: histories.markup,
    })[session.step]);

    // Changes are committed once they settle: when a drag ends, or after a short pause in
    // typing. While something is being dragged nothing is committed, so a whole drag is one step.
    const commitTimers = {};
    function scheduleCommit(name) {
      clearTimeout(commitTimers[name]);
      if (ui.dragging) return;
      commitTimers[name] = setTimeout(() => histories[name].commit(), 350);
    }
    const resetHistories = () => Object.values(histories).forEach((history) => history.reset());

    // -----------------------------------------------------------------------
    // Derived state

    const models = computed(() => ({
      x: fitAxis(session.axes.x.ticks, session.axes.x.scale, { checkTick: settings.checkTick }),
      y: fitAxis(session.axes.y.ticks, session.axes.y.scale, { checkTick: settings.checkTick }),
    }));
    const calibrated = computed(() => models.value.x.ok && models.value.y.ok);
    const xUnit = computed(() => unitFor('x', session.axes.x.unit));
    const yUnit = computed(() => unitFor('y', session.axes.y.unit));
    const frameError = computed(() => (session.corners ? frameProblem(session.corners) : null));
    const currentAxis = computed(() => STEPS[stepIndex(session.step)]?.axis ?? null);

    /** A warning when an axis' check tick is off by more than WARN_PERCENT, else ''. */
    function fitWarning(axis) {
      const model = models.value[axis];
      if (!model.ok || model.error * 100 <= WARN_PERCENT) return '';
      return `The check tick is ${percent(model.error)} of the axis away from where a ${model.kind === 'log' ? 'log' : 'linear'} scale puts it. `
        + 'The scale may be the wrong choice (piecewise if the label spacing changes partway, often at 2000 cm⁻¹), or a tick may be misplaced or mistyped.';
    }

    const axisReady = (axis) => models.value[axis].ok;

    const canEnter = (step) => {
      const framed = !!session.image && !frameError.value;
      return {
        import: true,
        frame: !!session.image,
        xaxis: framed,
        yaxis: framed && axisReady('x'),
        baseline: framed && axisReady('x') && axisReady('y'),
        peaks: framed && axisReady('x') && axisReady('y'),
        markup: framed && axisReady('x') && axisReady('y'),
        export: framed && axisReady('x') && axisReady('y'),
      }[step];
    };

    /**
     * Peaks with their values and descriptors, in the order chosen in the Peaks step.
     * Intensity is the user's choice if they made one, otherwise worked out from the
     * peak's absorbance above the baseline relative to the strongest peak.
     */
    const rows = computed(() => {
      if (!calibrated.value) return [];
      const { x, y } = models.value;
      const yUnitId = session.axes.y.unit;

      const list = session.points.map((point) => {
        const value = y.toValue(point.v);
        const baseV = baselineAt(session.baseline, point.u);
        const baseline = baseV === null ? null : y.toValue(baseV);
        const strength = baseline === null ? null : toAbsorbance(value, yUnitId) - toAbsorbance(baseline, yUnitId);
        return {
          id: point.id, x: x.toValue(point.u), y: value, baseline, strength,
          intensityChoice: point.intensity ?? '', width: point.width ?? '',
          shoulder: !!point.shoulder, split: !!point.split,
          ...assignmentFields(point.assignment),
        };
      });

      const strongest = Math.max(0, ...list.map((row) => row.strength ?? 0));
      for (const row of list) {
        row.autoIntensity = strongest > 0 ? classifyIntensity(row.strength / strongest, settings) : null;
        row.intensity = row.intensityChoice || row.autoIntensity;
      }

      const { key, dir } = session.sort;
      return list.sort((a, b) => (a[key] - b[key]) * (dir === 'asc' ? 1 : -1));
    });

    /** Baseline anchors with their values, highest wavenumber first. */
    const baselineRows = computed(() => {
      if (!calibrated.value || !session.baseline) return [];
      const { x, y } = models.value;
      return session.baseline
        .map((anchor) => ({ id: anchor.id, x: x.toValue(anchor.u), y: y.toValue(anchor.v) }))
        .sort((a, b) => b.x - a.x);
    });

    const decimals = (setting) => Math.min(6, Math.max(0, Math.round(Number(setting) || 0)));
    const formatX = (value) => value.toFixed(decimals(settings.xDecimals));
    const formatY = (value) => value.toFixed(decimals(settings.yDecimals));

    // -----------------------------------------------------------------------
    // Steps

    function goTo(step) {
      if (!canEnter(step)) return;
      if (step !== session.step) ui.selection = [];
      ui.assignFor = null;
      if (step === 'baseline' && !session.baseline) createDefaultBaseline();
      // These steps can't be used without the sidebar, so it opens for them.
      if (['xaxis', 'yaxis', 'markup', 'export'].includes(step)) settings.sidebarOpen = true;
      session.step = step;
      showStep();
    }

    function showStep() {
      if (!plotCanvas) return;
      const step = session.step;
      if (step === 'import' || step === 'export' || !sourceImage) return plotCanvas.show(step, null);
      if (step === 'frame') return plotCanvas.show('frame', sourceImage);
      ensureRectified();
      plotCanvas.show(step, rectified.canvas, rectified.layout);
    }

    /** A flat line at 90% of the plot height, for the user to drag onto the real baseline. */
    function createDefaultBaseline() {
      session.baseline = [0.03, 0.97].map((u) => ({ id: session.nextId++, u, v: 0.9 }));
      histories.baseline.reset();
    }

    /** Straighten the plot, unless the frame and margin are unchanged since last time. */
    function ensureRectified() {
      const key = JSON.stringify([session.corners, settings.marginPercent, session.image.dataUrl.length]);
      if (rectified?.key === key) return;
      const layout = rectifiedLayout(session.corners, settings.marginPercent / 100);
      rectified = { key, layout, canvas: rectifyImage(sourceImage, session.corners, layout) };
    }

    // -----------------------------------------------------------------------
    // Importing an image

    async function useImage({ dataUrl, name }) {
      busy.value = 'Loading image…';
      try {
        const image = await loadImage(dataUrl);
        resetSession();
        sourceImage = image;
        rectified = null;
        const width = image.naturalWidth;
        const height = image.naturalHeight;
        session.image = { dataUrl, width, height, name };
        session.corners = {
          tl: { x: width * 0.12, y: height * 0.12 },
          tr: { x: width * 0.88, y: height * 0.12 },
          br: { x: width * 0.88, y: height * 0.88 },
          bl: { x: width * 0.12, y: height * 0.88 },
        };
        resetHistories();
        goTo('frame');
      } catch {
        toast("That file couldn't be read as an image. Try a PNG, JPEG or WebP.");
      } finally {
        busy.value = '';
      }
    }

    async function useFile(file) {
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast("That isn't an image. Choose a PNG, JPEG or WebP file.");
      useImage({ dataUrl: await readAsDataUrl(file), name: file.name.replace(/\.[^.]+$/, '') });
    }

    const onFileChosen = (event) => { useFile(event.target.files[0]); event.target.value = ''; };
    const onDrop = (event) => { dragOver.value = false; useFile(event.dataTransfer.files[0]); };
    const useSample = () => useImage(makeSampleSpectrum());

    window.addEventListener('paste', (event) => {
      const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      // In Markup a pasted picture is added to the plot; anywhere else it replaces the scan.
      if (session.step === 'markup') addPicture(file);
      else useFile(file);
    });

    // -----------------------------------------------------------------------
    // Peaks and baseline anchors: adding, selection, deletion, sorting.
    // Both are "items" with { id, u, v }; the current step decides which list is edited.

    const isSelected = (id) => ui.selection.includes(id);
    const itemsKey = () => ({ baseline: 'baseline', markup: 'markup' })[session.step] ?? 'points';

    function select(ids) {
      ui.selection = ids;
    }

    function toggleSelected(id) {
      ui.selection = isSelected(id) ? ui.selection.filter((other) => other !== id) : [...ui.selection, id];
    }

    function addItem({ u, v }) {
      const id = session.nextId++;
      if (itemsKey() === 'baseline') {
        session.baseline = [...(session.baseline ?? []), { id, u, v }];
      } else if (itemsKey() === 'markup') {
        session.markup.push({ id, kind: 'text', u, v, ...DEFAULT_TEXT });
        editMarkup(id);
      } else {
        session.points.push({ id, u, v, intensity: null, width: null, shoulder: false, split: false });
      }
      ui.selection = [id];
      activeHistory.value.commit();
    }

    function deleteItems(ids) {
      if (!ids.length) return;
      const doomed = new Set(ids);
      const key = itemsKey();
      session[key] = (session[key] ?? []).filter((item) => !doomed.has(item.id));
      ui.selection = ui.selection.filter((id) => !doomed.has(id));
      activeHistory.value.commit();
    }

    /** Set a descriptor on a peak (intensity, width, shoulder, split). */
    function setPeakField(id, field, value) {
      const point = session.points.find((p) => p.id === id);
      if (point) point[field] = value === '' ? null : value;
    }

    /** Peaks currently selected, for editing several at once. */
    const selectedPoints = computed(() => session.points.filter((point) => ui.selection.includes(point.id)));

    /** The value all selected peaks share for a field, or 'mixed'. */
    function commonValue(field) {
      const values = new Set(selectedPoints.value.map((point) => point[field] ?? ''));
      return values.size === 1 ? [...values][0] : 'mixed';
    }

    /** 'on', 'off' or 'mixed' for a yes/no field across the selected peaks. */
    function flagState(field) {
      const on = selectedPoints.value.filter((point) => point[field]).length;
      return on === 0 ? 'off' : on === selectedPoints.value.length ? 'on' : 'mixed';
    }

    /** Set a field on every selected peak, as one undo step. */
    function setSelectedField(field, value) {
      for (const point of selectedPoints.value) point[field] = value === '' ? null : value;
      histories.peaks.commit();
    }

    /** Turn a flag on for all selected peaks, or off if every one already has it. */
    const toggleSelectedFlag = (field) => setSelectedField(field, flagState(field) !== 'on');

    // List selection works like a file list:
    //   click             select just this row
    //   Ctrl/Cmd + click  add or remove this row
    //   Shift + click     select the range from the last clicked row (Ctrl+Shift adds it)
    let rangeStart = null;

    function clickRow(id, event) {
      const ordered = ({ baseline: baselineRows.value, markup: session.markup }[session.step] ?? rows.value).map((row) => row.id);
      const adding = event.ctrlKey || event.metaKey;

      if (event.shiftKey && ordered.includes(rangeStart)) {
        const [from, to] = [ordered.indexOf(rangeStart), ordered.indexOf(id)].sort((a, b) => a - b);
        const range = ordered.slice(from, to + 1);
        select(adding ? [...new Set([...ui.selection, ...range])] : range);
        return;
      }
      if (adding) toggleSelected(id);
      else select([id]);
      rangeStart = id;
    }

    function sortBy(key) {
      if (session.sort.key === key) session.sort.dir = session.sort.dir === 'asc' ? 'desc' : 'asc';
      else session.sort = { key, dir: key === 'x' ? 'desc' : 'asc' };
    }

    const sortMark = (key) => (session.sort.key === key ? (session.sort.dir === 'asc' ? '↑' : '↓') : '');

    const undo = () => activeHistory.value?.undo();
    const redo = () => activeHistory.value?.redo();

    // -----------------------------------------------------------------------
    // Calibration helpers for the template

    const tickName = (axis, index) => {
      if (index !== 1) return index === 0 ? 'First tick' : 'Last tick';
      const scale = session.axes[axis].scale;
      if (scale === 'piecewise') return 'Break point';
      return scale && settings.checkTick ? 'Check tick' : 'Middle tick';
    };
    const tickUsed = (axis, index) => index !== 1 || usesMiddleTick(session.axes[axis].scale, settings.checkTick);
    const isActiveTick = (axis, index) => ui.activeTick?.axis === axis && ui.activeTick.index === index;
    const axisQuantity = (axis) => (axis === 'x' ? xUnit.value.quantity : yUnit.value.quantity);
    const placeholder = (axis, index) => {
      const examples = axis === 'x'
        ? { 'cm-1': [4000, 2000, 400], um: [2.5, 5, 25] }[session.axes.x.unit]
        : { pctT: [0, 50, 100], T: [0, 0.5, 1], A: [0, 1, 2] }[session.axes.y.unit];
      return `e.g. ${examples[index]}`;
    };

    // -----------------------------------------------------------------------
    // Export

    const notesText = (row) => [row.shoulder && 'shoulder', row.split && 'split'].filter(Boolean).join('; ');

    /** The export as columns and rows of text. `ascii` keeps units spreadsheet-safe. */
    function exportTable(ascii) {
      const unitText = (unit) => (ascii ? unit.ascii : unit.label);
      const xTitle = `${xUnit.value.quantity} (${unitText(xUnit.value)})`;
      const yTitle = `${yUnit.value.quantity} (${unitText(yUnit.value)})`;

      // Each peak column: its title, alignment and how to print a row. Only the columns
      // switched on in the Export tab are included.
      const columns = [
        { key: 'x', title: xTitle, align: 'right', cell: (row) => formatX(row.x) },
        { key: 'y', title: yTitle, align: 'right', cell: (row) => formatY(row.y) },
        { key: 'baseline', title: `Baseline (${unitText(yUnit.value)})`, align: 'right', cell: (row) => (row.baseline === null ? '' : formatY(row.baseline)) },
        { key: 'intensity', title: 'Intensity', align: 'left', cell: (row) => INTENSITIES.find((i) => i.id === row.intensity)?.label ?? '' },
        { key: 'width', title: 'Width', align: 'left', cell: (row) => row.width || '' },
        { key: 'notes', title: 'Notes', align: 'left', cell: notesText },
        { key: 'assignment', title: 'Assignment', align: 'left', cell: (row) => row.assignmentLabel },
      ].filter((column) => settings.exportColumns[column.key]);

      return {
        columns,
        rows: rows.value.map((row) => columns.map((column) => column.cell(row))),
      };
    }

    /** The peak columns that can be switched on and off, for the Export tab. */
    const EXPORT_COLUMNS = computed(() => [
      { key: 'x', label: `${xUnit.value.quantity} (${xUnit.value.label})` },
      { key: 'y', label: `${yUnit.value.quantity} (${yUnit.value.label})` },
      { key: 'baseline', label: 'Baseline' },
      { key: 'intensity', label: 'Intensity' },
      { key: 'width', label: 'Width' },
      { key: 'notes', label: 'Notes' },
      { key: 'assignment', label: 'Assignment' },
    ]);

    /** True for the only column still switched on, which can't be switched off. */
    const isLastColumn = (key) =>
      settings.exportColumns[key] && Object.values(settings.exportColumns).filter(Boolean).length === 1;

    const exportText = computed(() => {
      if (exportFormat.value === 'png') return '';
      if (exportFormat.value === 'report') {
        return toReport(xUnit.value.label, rows.value.map((row) => ({ value: formatX(row.x), descriptors: descriptorList(row) })));
      }
      const ascii = exportFormat.value === 'csv';
      const { columns, rows: cells } = exportTable(ascii);
      return ascii ? toCSV(columns, cells) : toMarkdown(columns, cells);
    });

    const exportExtension = computed(() => ({ csv: 'csv', md: 'md', report: 'txt', png: 'png' })[exportFormat.value]);
    const exportFilename = computed(() =>
      `${(session.image?.name || 'spectrum').replace(/[^\w.-]+/g, '-')}-${exportFormat.value === 'png' ? 'plot' : 'peaks'}.${exportExtension.value}`);

    async function copyExport() {
      if (exportFormat.value === 'png') {
        try {
          // A promise of the image, so the copy still counts as part of the click while it's made.
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': makeExportImage() })]);
          toast('Copied to the clipboard.');
        } catch {
          toast('This browser blocked copying the image. Use Download instead.');
        }
        return;
      }
      try {
        await navigator.clipboard.writeText(exportText.value);
        toast('Copied to the clipboard.');
      } catch {
        toast('This browser blocked copying. Select the text in the preview and copy it instead.');
      }
    }

    let downloads = null;
    window.claude?.use?.('downloads').then((namespace) => {
      downloads = namespace;
      canDownload.value = !!namespace;
    });

    async function downloadExport() {
      const filename = exportFilename.value;
      let data;
      try {
        data = exportFormat.value === 'png' ? await makeExportImage() : exportText.value;
      } catch (error) {
        return toast(error.message);
      }
      if (!data) return;
      if (!downloads) return downloadWithLink(filename, data);
      try {
        await downloads.save({ filename, data });
      } catch (error) {
        if (error?.code !== 'declined') toast("The download didn't go through. Use Copy to clipboard instead.");
      }
    }

    // -----------------------------------------------------------------------
    // Sidebar width: drag the divider; double-click it to reset.

    function startResize(event) {
      event.preventDefault();
      const move = (moveEvent) => {
        const width = window.innerWidth - moveEvent.clientX - (sidebarDocked.value ? 0 : FLOAT_GAP);
        settings.sidebarWidth = Math.round(Math.min(window.innerWidth * 0.6, Math.max(260, width)));
      };
      const stop = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', stop);
        document.body.classList.remove('resizing');
      };
      document.body.classList.add('resizing');
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', stop);
    }
    const resetSidebar = () => { settings.sidebarWidth = DEFAULT_SETTINGS.sidebarWidth; };

    // -----------------------------------------------------------------------
    // Settings, toasts, keyboard

    const openSettings = () => settingsDialog.value.showModal();
    const closeSettings = () => settingsDialog.value.close();
    const fit = () => plotCanvas?.fit();
    const zoomIn = () => plotCanvas?.zoomBy(1.25);
    const zoomOut = () => plotCanvas?.zoomBy(0.8);
    const zoomPercent = computed(() => `${Math.round(ui.zoom * 100)}%`);

    // A vertical mouse wheel over the tab bar scrolls it sideways, since it only scrolls that way.
    function scrollTabs(event) {
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;  // trackpads already scroll sideways
      const tabs = event.currentTarget;
      if (tabs.scrollWidth <= tabs.clientWidth) return;
      event.preventDefault();
      tabs.scrollLeft += event.deltaY;
    }
    // Theme: 'device' leaves color-scheme to the system; light or dark pins it (see :root[data-theme] in app.css).
    // Applied synchronously so the canvas, which reads the CSS colors when it draws, redraws in the new theme.
    watch(() => settings.theme, (theme) => {
      if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
      else delete document.documentElement.dataset.theme;
      try { localStorage.setItem('irpp-theme', theme); } catch { /* storage blocked: the theme still applies once settings load */ }
      plotCanvas?.render();
    }, { immediate: true, flush: 'sync' });
    // In Device mode the colors can change without the state changing: the system switches, or the artifact
    // viewer sets a new inline color-scheme on <html>. Redraw the canvas for either.
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => plotCanvas?.render());
    new MutationObserver(() => plotCanvas?.render()).observe(document.documentElement, { attributeFilter: ['style'] });

    const toggleSidebar = () => { settings.sidebarOpen = !settings.sidebarOpen; };
    // Export docks the sidebar beside its preview (nothing there pans); every other step floats it over the canvas.
    const sidebarDocked = computed(() => session.step === 'export');
    // How much of the canvas's right edge the floating sidebar hides, in pixels (none when stacked on narrow screens).
    const viewportWidth = ref(window.innerWidth);
    window.addEventListener('resize', () => { viewportWidth.value = window.innerWidth; });
    const coveredRight = computed(() => (settings.sidebarOpen && !sidebarDocked.value && viewportWidth.value > 760
      ? settings.sidebarWidth + 2 * FLOAT_GAP : 0));
    const controlsShown = computed(() => settings.showControls ?? window.innerWidth > 760);
    const toggleControls = () => { settings.showControls = !controlsShown.value; };
    const controls = computed(() => [...(CONTROLS[session.step] ?? []), ...PRECISION_CONTROLS, ...VIEW_CONTROLS]
      .map(([action, how]) => ({ action, parts: controlParts(how) })));
    const hasCanvas = computed(() => !!session.image && !['import', 'export'].includes(session.step));
    // Matches PlotCanvas.rulersVisible: rulers are drawn while editing baseline anchors or peaks.
    const rulersShown = computed(() => settings.showRulers && ['baseline', 'peaks', 'markup'].includes(session.step));

    // Keep the current tab in view when the tab row scrolls.
    watch(() => session.step, () => nextTick(() => {
      document.querySelector('.step.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }));

    let toastTimer = null;
    function toast(message) {
      ui.toast = message;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { ui.toast = ''; }, 3500);
    }

    window.addEventListener('keydown', (event) => {
      const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(event.target.tagName);
      if (typing || settingsDialog.value?.open || ui.grabbing) return;
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && event.key === '\\') { event.preventDefault(); return toggleSidebar(); }
      if (command && key === 'z') { event.preventDefault(); return event.shiftKey ? redo() : undo(); }
      if (command && key === 'y') { event.preventDefault(); return redo(); }
      if (event.key === '?' && hasCanvas.value) { event.preventDefault(); return toggleControls(); }
      if (event.key === 'Escape' && ui.assignFor !== null) { ui.assignFor = null; return; }
      if ((event.key === 'Escape' || event.key === 'Enter') && ui.cropping !== null) { event.preventDefault(); plotCanvas.endCrop(); return; }
      if (!['peaks', 'baseline', 'markup'].includes(session.step)) return;
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteItems(ui.selection); }
      if (command && key === 'a') { event.preventDefault(); select((session[itemsKey()] ?? []).map((item) => item.id)); }
      if (event.key === 'Escape') select([]);
    });

    // -----------------------------------------------------------------------
    // Suggested assignments: a menu next to a peak, from the reference table

    /** A peak's assignment for the table and exports: its id, full label, and the label in two parts. */
    function assignmentFields(id) {
      const entry = id ? assignmentById(id) : null;
      return {
        assignment: entry ? id : null,
        assignmentLabel: entry ? assignmentLabel(entry) : '',
        assignmentGroup: entry ? assignmentGroup(entry) : '',
        assignmentCompound: entry ? entry.compound : '',
      };
    }

    /** The open menu's contents: the peak, and the table rows to offer for it. */
    const assignMenu = computed(() => {
      const row = rows.value.find((r) => r.id === ui.assignFor);
      if (!row) return null;
      // The table is in cm⁻¹; wavelength axes (µm) are converted.
      const wavenumber = session.axes.x.unit === 'um' ? 10000 / row.x : row.x;
      const items = suggestAssignments(wavenumber, row);
      // An assignment the peak was moved away from stays visible, marked, so it can be cleared.
      const current = row.assignment && !items.some((item) => item.entry.id === row.assignment)
        ? assignmentById(row.assignment) : null;
      if (current) items.unshift({ entry: current, band: -1, mismatches: 0, outside: true });
      return { row, items };
    });

    const assignMenuPosition = reactive({ left: 0, top: 0 });

    async function openAssignments(id) {
      select([id]);
      ui.assignFor = id;
      await nextTick();
      placeAssignMenu();
    }

    /**
     * Next to the peak without covering it: to its right, left, below or above,
     * whichever fits first inside the canvas area.
     */
    function placeAssignMenu() {
      const menu = assignMenuEl.value;
      if (!menu) return;
      const host = canvasHost.value.getBoundingClientRect();
      const area = { left: host.left, top: host.top, bottom: host.bottom, right: host.right - coveredRight.value };  // clear of the sidebar
      const point = plotCanvas.clientPointOf(ui.assignFor)
        ?? { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
      const { offsetWidth: width, offsetHeight: height } = menu;
      const gap = 16, edge = 8;
      const clampX = (x) => Math.max(area.left + edge, Math.min(x, area.right - width - edge));
      const clampY = (y) => Math.max(area.top + edge, Math.min(y, area.bottom - height - edge));
      const candidates = [
        { left: point.x + gap, top: clampY(point.y - 24) },             // right
        { left: point.x - gap - width, top: clampY(point.y - 24) },     // left
        { left: clampX(point.x - width / 2), top: point.y + gap },      // below
        { left: clampX(point.x - width / 2), top: point.y - 2 * gap - height }, // above, clear of the label
      ];
      const fits = ({ left, top }) => left >= area.left + edge && left + width <= area.right - edge
        && top >= area.top + edge && top + height <= area.bottom - edge;
      const chosen = candidates.find(fits) ?? { left: clampX(candidates[0].left), top: clampY(candidates[0].top) };
      Object.assign(assignMenuPosition, chosen);
    }

    /** Pick an entry for the open peak; picking its current one clears it. */
    function setAssignment(entryId) {
      const point = session.points.find((p) => p.id === ui.assignFor);
      if (point) point.assignment = point.assignment === entryId ? null : entryId;
    }

    // A press anywhere outside the menu closes it.
    window.addEventListener('pointerdown', (event) => {
      if (ui.assignFor !== null && !assignMenuEl.value?.contains(event.target)) ui.assignFor = null;
    }, true);

    // -----------------------------------------------------------------------
    // Markup: text, images and structures over the plot (see markup.js)

    const markupFileInput = ref(null);
    const smilesInput = ref('');      // the "Add structure" field
    const smilesError = ref('');
    const editSmilesError = ref('');  // for the selected structure's own field

    /** The one selected markup item, for the settings in the sidebar. */
    const selectedMarkup = computed(() => (session.step === 'markup' && ui.selection.length === 1
      ? session.markup.find((item) => item.id === ui.selection[0]) ?? null : null));

    const markupName = (item) => ({
      text: item.text?.split('\n')[0] || '(empty text)',
      image: 'Image',
      structure: `Structure: ${item.smiles}`,
    })[item.kind];

    /** Add text in the middle of the view (double-click or T add it at the pointer instead). */
    const addText = () => addItem(plotCanvas.viewCentrePlot());

    async function addPicture(file) {
      if (!file?.type.startsWith('image/')) return toast("That isn't an image. Choose a PNG, JPEG or WebP file.");
      try {
        placePicture({ kind: 'image', opacity: 1, ...(await pictureFromFile(file)) });
      } catch (error) {
        toast(error.message);
      }
    }
    const onMarkupFileChosen = (event) => { addPicture(event.target.files[0]); event.target.value = ''; };

    async function addStructure() {
      try {
        const picture = await pictureFromSmiles(smilesInput.value);
        placePicture({ kind: 'structure', smiles: smilesInput.value.trim(), opacity: 1, ...DEFAULT_STRUCTURE_BACKGROUND, ...picture });
        smilesInput.value = '';
        smilesError.value = '';
      } catch (error) {
        smilesError.value = error.message;
      }
    }

    /** Put a picture in the middle of the view, at its default width, and select it. */
    function placePicture(fields) {
      const id = session.nextId++;
      const { plot } = rectified.layout;
      const { u, v } = plotCanvas.viewCentrePlot();
      const w = DEFAULT_PICTURE_WIDTH[fields.kind];
      const h = (w * plot.w * fields.aspect) / plot.h; // its height, as a share of the plot's height
      session.markup.push({ id, u: u - w / 2, v: v + h / 2, w, ...fields });
      ui.selection = [id];
      histories.markup.commit();
    }

    /** Redraw the selected structure from edited SMILES; a bad edit keeps the old drawing. */
    async function updateStructure(smiles) {
      const item = selectedMarkup.value;
      if (!item || smiles.trim() === item.smiles) return;
      try {
        Object.assign(item, await pictureFromSmiles(smiles), { smiles: smiles.trim() });
        editSmilesError.value = '';
      } catch (error) {
        editSmilesError.value = error.message;
      }
    }

    /** Crop an image: the canvas shows the whole picture with handles on the kept part. */
    function startCrop(id) {
      select([id]);
      settings.sidebarOpen = true;
      ui.cropping = id;
    }
    const toggleCrop = (id) => (ui.cropping === id ? plotCanvas.endCrop() : startCrop(id));

    /** Show the whole picture again, keeping it where it was. */
    function resetCrop(item) {
      const crop = item.crop;
      if (!crop) return;
      const { plot } = rectified.layout;
      const fullW = item.w / crop.w;                        // share of the plot's width
      const fullAspect = (item.aspect * crop.w) / crop.h;
      const fullH = (fullW * plot.w * fullAspect) / plot.h; // share of the plot's height
      Object.assign(item, { u: item.u - crop.x * fullW, v: item.v + crop.y * fullH, w: fullW, aspect: fullAspect });
      delete item.crop;
      histories.markup.commit();
    }

    // Cropping ends when the image is no longer the one thing selected, or the step changes.
    watch(() => [ui.selection.join(), session.step], () => {
      if (ui.cropping !== null && !(session.step === 'markup' && ui.selection.length === 1 && ui.selection[0] === ui.cropping)) {
        plotCanvas?.endCrop();
      }
    });

    // A text item left empty removes itself once it's no longer selected.
    watch(() => [...ui.selection], (now, before) => {
      const kept = new Set(now);
      const empty = new Set(session.markup
        .filter((item) => item.kind === 'text' && !kept.has(item.id) && before.includes(item.id) && !item.text.trim())
        .map((item) => item.id));
      if (!empty.size) return;
      session.markup = session.markup.filter((item) => !empty.has(item.id));
      histories.markup.commit();
    });

    // Layers: the list shows the top layer first; rows are dragged to reorder.
    const markupLayers = computed(() => [...session.markup].reverse());
    const layerDrag = reactive({ id: null, over: null, after: false });

    function onLayerDragStart(item, event) {
      layerDrag.id = item.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', markupName(item)); // Firefox only starts a drag with data
    }

    function onLayerDragOver(item, event) {
      if (layerDrag.id === null) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      const box = event.currentTarget.getBoundingClientRect();
      layerDrag.over = item.id;
      layerDrag.after = event.clientY > box.top + box.height / 2;
    }

    function onLayerDrop() {
      const { id, over, after } = layerDrag;
      onLayerDragEnd();
      if (id === null || over === null || id === over) return;
      const shown = markupLayers.value.filter((item) => item.id !== id);
      const moved = session.markup.find((item) => item.id === id);
      shown.splice(shown.findIndex((item) => item.id === over) + (after ? 1 : 0), 0, moved);
      session.markup = shown.reverse();
      histories.markup.commit();
    }

    function onLayerDragEnd() {
      Object.assign(layerDrag, { id: null, over: null, after: false });
    }

    /** Structures saved before their background was adjustable had a white one drawn in; redraw them. */
    async function upgradeStructures() {
      for (const item of session.markup ?? []) {
        if (item.kind !== 'structure' || item.background !== undefined) continue;
        try {
          Object.assign(item, await pictureFromSmiles(item.smiles), DEFAULT_STRUCTURE_BACKGROUND);
        } catch {
          Object.assign(item, DEFAULT_STRUCTURE_BACKGROUND);
        }
      }
    }

    /** Select an item and put the cursor in its main field (double-clicking it does this). */
    async function editMarkup(id) {
      ui.selection = [id];
      settings.sidebarOpen = true;
      editSmilesError.value = '';
      await nextTick();
      const field = document.querySelector('#markup-text, #markup-smiles');
      field?.focus();
      field?.select?.();
    }

    // -----------------------------------------------------------------------
    // Exported picture (PNG). The preview is a stack of canvases, one per layer (see
    // export-image.js): the Show checkboxes just hide or show a layer, and a layer is drawn
    // again only when what's on it changes. The PNG itself is made on Copy or Download.

    const exportStack = ref(null);      // the preview's element
    const previewLayers = {};           // name -> { key, canvas }
    let previewJob = 0;

    /** What the picture is made from. */
    function imageInput() {
      ensureRectified();
      const { labels } = settings.exportImage;
      const byId = new Map(rows.value.map((row) => [row.id, row]));
      const peaks = session.points.map((point) => {
        const row = byId.get(point.id);
        let label = '';
        if (row) label = formatX(row.x);
        if (row && labels === 'assignment' && row.assignmentGroup) label += `\n${row.assignmentGroup}`;
        return { u: point.u, v: point.v, label };
      });
      return {
        image: rectified.canvas, layout: rectified.layout, peaks,
        baseline: session.baseline, markup: session.markup, margin: settings.marginPercent / 100,
      };
    }

    /** The preview's resolution: about the screen's, kept to a few megapixels a layer. */
    function previewScale(layout) {
      const budget = Math.sqrt(3e6 / (layout.width * layout.height));
      return Math.min(window.devicePixelRatio || 1, 2, budget);
    }

    async function refreshExportPreview() {
      if (session.step !== 'export' || exportFormat.value !== 'png' || !sourceImage || !calibrated.value) return;
      const job = ++previewJob;
      const input = imageInput();
      const scale = previewScale(input.layout);
      // What each layer depends on; a layer whose key is unchanged is kept as it is.
      const keys = {
        plot: [rectified.key, scale],
        baseline: [rectified.key, scale, input.baseline, input.margin],
        markup: [rectified.key, scale, input.markup],
        markers: [rectified.key, scale, input.peaks.map(({ u, v }) => [u, v])],
        labels: [rectified.key, scale, input.peaks],
      };
      try {
        for (const name of IMAGE_LAYERS) {
          const key = JSON.stringify(keys[name]);
          if (previewLayers[name]?.key === key) continue;
          const canvas = await renderLayer(name, input, scale);
          if (job !== previewJob) return; // a newer refresh is on its way
          canvas.removeAttribute('style'); // Konva's own sizing and positioning; the stylesheet places the layers
          canvas.className = 'export-layer';
          canvas.dataset.layer = name;
          previewLayers[name] = { key, canvas };
        }
      } catch (error) {
        toast(error.message);
      }
      mountExportPreview();
    }

    /** Put the layer canvases in the preview (it is rebuilt when the format or step changes) and show the chosen ones. */
    function mountExportPreview() {
      const stack = exportStack.value;
      if (!stack) return;
      IMAGE_LAYERS.forEach((name, index) => {
        const canvas = previewLayers[name]?.canvas;
        if (canvas && stack.children[index] !== canvas) stack.insertBefore(canvas, stack.children[index] ?? null);
      });
      while (stack.children.length > IMAGE_LAYERS.length) stack.lastChild.remove();
      showExportLayers();
    }

    function showExportLayers() {
      const shown = new Set(visibleLayers(settings.exportImage));
      for (const name of IMAGE_LAYERS) {
        const canvas = previewLayers[name]?.canvas;
        if (canvas) canvas.hidden = !shown.has(name);
      }
    }

    /** The PNG at the chosen resolution, made when it's copied or downloaded. */
    const makeExportImage = () => renderPlotImage(imageInput(), { ...settings.exportImage });

    let previewTimer = null;
    watch([exportFormat, () => session.step, () => settings.exportImage.labels, () => settings.marginPercent, rows,
      () => session.markup, () => session.baseline], () => {
      clearTimeout(previewTimer);
      previewTimer = setTimeout(refreshExportPreview, 150);
    }, { deep: true });
    // The preview element is new each time the Image format is shown.
    watch(exportStack, (stack) => { if (stack) mountExportPreview(); });
    // Showing and hiding layers needs no drawing.
    watch(() => [settings.exportImage.markers, settings.exportImage.peakLabels, settings.exportImage.baseline, settings.exportImage.markup],
      showExportLayers);

    // Keep the selected row visible when a peak is picked on the graph.
    watch(() => ui.selection.at(-1), (id) => nextTick(() => {
      document.querySelector(`[data-peak="${id}"]`)?.scrollIntoView({ block: 'nearest' });
    }));

    // -----------------------------------------------------------------------
    // Start-up

    onMounted(async () => {
      plotCanvas = new PlotCanvas(canvasHost.value, {
        session, ui, settings,
        getModels: () => models.value,
        actions: {
          addItem, select, toggleSelected, openAssignments, editMarkup, startCrop,
          dragEnded: () => activeHistory.value?.commit(),
        },
        loupe: loupe.value,
        coveredRight: () => coveredRight.value,
      });

      await restoreSaved();
      if (session.image) {
        try {
          sourceImage = await loadImage(session.image.dataUrl);
        } catch {
          resetSession();
        }
      }
      if (!canEnter(session.step)) session.step = session.image ? 'frame' : 'import';
      await upgradeStructures();
      resetHistories();
      showStep();
      startAutosave();

      watch(() => session.axes.x, () => scheduleCommit('x'), { deep: true });
      watch(() => session.axes.y, () => scheduleCommit('y'), { deep: true });
      watch(() => session.points, () => scheduleCommit('peaks'), { deep: true });
      watch(() => session.markup, () => scheduleCommit('markup'), { deep: true });
      watch(() => session.corners, () => scheduleCommit('frame'), { deep: true });
      watch(() => session.baseline, () => scheduleCommit('baseline'), { deep: true });
      watch([session, ui, settings, models], () => plotCanvas.render(), { deep: true });
      watch(() => [settings.marginPercent, settings.showRulers], () => showStep());
    });

    return {
      // refs
      canvasHost, loupe, assignMenuEl, fileInput, markupFileInput, settingsDialog,
      // state
      session, settings, ui, models, rows, baselineRows, busy, dragOver, frameError, exportFormat, exportText,
      exportFilename, exportExtension, canDownload, xUnit, yUnit, calibrated, currentAxis,
      activeHistory,
      // constants
      STEPS, X_UNITS, Y_UNITS, SCALE_OPTIONS, INTENSITIES, WIDTHS,
      // actions
      goTo, canEnter, onFileChosen, onDrop, useSample, fit, zoomIn, zoomOut, zoomPercent, scrollTabs, toggleSidebar, sidebarDocked, THEMES, controlsShown, toggleControls, controls, hasCanvas, rulersShown,
      isSelected, clickRow, deleteItems, setPeakField, selectedPoints, commonValue, flagState, setSelectedField, toggleSelectedFlag, selectedMarkup, markupName, markupLayers, layerDrag, onLayerDragStart, onLayerDragOver, onLayerDrop, onLayerDragEnd, toggleCrop, resetCrop, addText, addStructure, updateStructure, onMarkupFileChosen, smilesInput, smilesError, editSmilesError, MARKUP_COLORS, exportStack, assignMenu, assignMenuPosition, openAssignments, setAssignment, formatBand, ASSIGNMENT_SOURCE: SOURCE, sortBy, sortMark, undo, redo,
      EXPORT_COLUMNS, isLastColumn,
      tickName, tickUsed, isActiveTick, axisQuantity, placeholder, fitWarning,
      formatX, formatY, copyExport, downloadExport, openSettings, closeSettings, startResize, resetSidebar,
      setActiveTick: (axis, index) => { ui.activeTick = { axis, index }; },
    };
  },
};

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function downloadWithLink(filename, data) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type: 'text/plain' }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const app = createApp(App);
app.mount('#app');
window.irPeakPicker = { session, ui, settings }; // handy for debugging in the console
