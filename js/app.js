// The app: steps, sidebar and keyboard, wired to the canvas and the shared state.
// The page's markup (index.html) is the Vue template for this component.

import {
  STEPS, stepIndex, X_UNITS, Y_UNITS, unitFor, settings, session, ui,
  resetSession, restoreSaved, startAutosave,
} from './store.js';
import { fitAxis, usesMiddleTick, percent, SCALE_OPTIONS } from './axis.js';
import { frameProblem, rectifiedLayout, rectifyImage } from './geometry.js';
import { History } from './history.js';
import { PlotCanvas } from './canvas.js';
import { toCSV, toMarkdown, toReport } from './export.js';
import { baselineAt, toAbsorbance, classifyIntensity, descriptorList, INTENSITIES, WIDTHS } from './baseline.js';
import { makeSampleSpectrum } from './sample.js';

const { createApp, computed, ref, reactive, watch, onMounted, nextTick } = window.Vue;

const App = {
  setup() {
    // Template refs
    const canvasHost = ref(null);
    const loupe = ref(null);
    const fileInput = ref(null);
    const settingsDialog = ref(null);
    const confirmDialog = ref(null);

    const dragOver = ref(false);
    const busy = ref('');
    const exportFormat = ref('csv');      // 'csv' | 'md' | 'report'
    const exportContent = ref('peaks');   // 'peaks' | 'baseline'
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
      peaks: new History({ read: () => JSON.stringify(session.points), write: restorePoints }),
    };

    function restorePoints(json) {
      session.points = JSON.parse(json);
      const ids = new Set(session.points.map((point) => point.id));
      ui.selection = ui.selection.filter((id) => ids.has(id));
    }

    const activeHistory = computed(() =>
      ({ frame: histories.frame, xaxis: histories.x, yaxis: histories.y, baseline: histories.baseline, peaks: histories.peaks })[session.step]);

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

    /** How good is an axis' fit? null when fine (or not calibrated yet), else 'warn' or 'block'. */
    function fitLevel(axis) {
      const model = models.value[axis];
      if (!model.ok) return null;
      const off = model.error * 100;
      if (settings.blockEnabled && off > settings.blockPercent) return 'block';
      if (off > settings.warnPercent) return 'warn';
      return null;
    }

    function fitWarning(axis) {
      const level = fitLevel(axis);
      if (!level) return '';
      const model = models.value[axis];
      const how = `The check tick is ${percent(model.error)} of the axis away from where a ${model.kind === 'log' ? 'log' : 'linear'} scale puts it`;
      if (level === 'block') return `${how}, above the ${settings.blockPercent}% limit set in Settings. Fix the ticks to continue.`;
      return `${how}. The scale may be the wrong choice (piecewise if the label spacing changes partway, often at 2000 cm⁻¹), or a tick may be misplaced or mistyped.`;
    }

    const axisReady = (axis) => models.value[axis].ok && fitLevel(axis) !== 'block';

    const canEnter = (step) => {
      const framed = !!session.image && !frameError.value;
      return {
        import: true,
        frame: !!session.image,
        xaxis: framed,
        yaxis: framed && axisReady('x'),
        baseline: framed && axisReady('x') && axisReady('y'),
        peaks: framed && axisReady('x') && axisReady('y'),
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

    async function goTo(step) {
      if (!canEnter(step)) return;
      if (!(await confirmPoorFits(session.step, step))) return;
      if (step !== session.step) ui.selection = [];
      if (step === 'baseline' && !session.baseline) createDefaultBaseline();
      // These steps can't be used without the sidebar, so it opens for them.
      if (['xaxis', 'yaxis', 'export'].includes(step)) settings.sidebarOpen = true;
      session.step = step;
      showStep();
    }

    /**
     * Moving forward past an axis step with a poor fit asks first (unless turned off in
     * Settings). Resolves true to go ahead.
     */
    async function confirmPoorFits(from, to) {
      if (!settings.warnPopup) return true;
      const passed = STEPS.slice(stepIndex(from), stepIndex(to)).filter((step) => step.axis);
      const poor = passed.filter((step) => fitLevel(step.axis) === 'warn');
      if (!poor.length) return true;
      return askToConfirm({
        title: poor.length > 1 ? 'Both axes fit poorly' : `The ${poor[0].label} fits poorly`,
        items: poor.map((step) => `${step.label}: check tick ${percent(models.value[step.axis].error)} of the axis off.`),
        message: 'Peak values will be off by about as much. You can go back and adjust the ticks, or continue anyway.',
        confirmLabel: 'Continue anyway',
        cancelLabel: 'Go back',
      });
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
    // Confirmation popup

    const confirmState = reactive({ title: '', message: '', items: [], confirmLabel: 'OK', cancelLabel: 'Cancel', resolve: null });

    function askToConfirm(options) {
      Object.assign(confirmState, options);
      confirmDialog.value.showModal();
      return new Promise((resolve) => { confirmState.resolve = resolve; });
    }

    function answerConfirm(answer) {
      confirmDialog.value.close();
      confirmState.resolve?.(answer);
      confirmState.resolve = null;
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
        toast('That file could not be read as an image.');
      } finally {
        busy.value = '';
      }
    }

    async function useFile(file) {
      if (!file) return;
      if (!file.type.startsWith('image/')) return toast('Choose an image file (PNG, JPEG, WebP…).');
      useImage({ dataUrl: await readAsDataUrl(file), name: file.name.replace(/\.[^.]+$/, '') });
    }

    const onFileChosen = (event) => { useFile(event.target.files[0]); event.target.value = ''; };
    const onDrop = (event) => { dragOver.value = false; useFile(event.dataTransfer.files[0]); };
    const useSample = () => useImage(makeSampleSpectrum());

    window.addEventListener('paste', (event) => {
      const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) useFile(file);
    });

    // -----------------------------------------------------------------------
    // Peaks and baseline anchors: adding, selection, deletion, sorting.
    // Both are "items" with { id, u, v }; the current step decides which list is edited.

    const isSelected = (id) => ui.selection.includes(id);
    const itemsKey = () => (session.step === 'baseline' ? 'baseline' : 'points');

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
      const ordered = (session.step === 'baseline' ? baselineRows.value : rows.value).map((row) => row.id);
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
        ? { 'cm-1': [4000, 2000, 400], um: [2.5, 5, 25], nm: [2500, 5000, 25000] }[session.axes.x.unit]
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

      if (exportContent.value === 'baseline') {
        const anchors = baselineRows.value;
        return {
          columns: [{ title: xTitle, align: 'right' }, { title: `Baseline ${yTitle.charAt(0).toLowerCase()}${yTitle.slice(1)}`, align: 'right' }],
          rows: anchors.map((anchor) => [formatX(anchor.x), formatY(anchor.y)]),
        };
      }

      // Each peak column: its title, alignment and how to print a row. Only the columns
      // switched on in the Export tab are included.
      const columns = [
        { key: 'x', title: xTitle, align: 'right', cell: (row) => formatX(row.x) },
        { key: 'y', title: yTitle, align: 'right', cell: (row) => formatY(row.y) },
        { key: 'baseline', title: `Baseline (${unitText(yUnit.value)})`, align: 'right', cell: (row) => (row.baseline === null ? '' : formatY(row.baseline)) },
        { key: 'intensity', title: 'Intensity', align: 'left', cell: (row) => INTENSITIES.find((i) => i.id === row.intensity)?.label ?? '' },
        { key: 'width', title: 'Width', align: 'left', cell: (row) => row.width || '' },
        { key: 'notes', title: 'Notes', align: 'left', cell: notesText },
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
    ]);

    /** True for the only column still switched on, which can't be switched off. */
    const isLastColumn = (key) =>
      settings.exportColumns[key] && Object.values(settings.exportColumns).filter(Boolean).length === 1;

    const exportText = computed(() => {
      if (exportFormat.value === 'report') {
        return toReport(xUnit.value.label, rows.value.map((row) => ({ value: formatX(row.x), descriptors: descriptorList(row) })));
      }
      const ascii = exportFormat.value === 'csv';
      const { columns, rows: cells } = exportTable(ascii);
      return ascii ? toCSV(columns, cells) : toMarkdown(columns, cells);
    });

    function setExportContent(content) {
      exportContent.value = content;
      if (content === 'baseline' && exportFormat.value === 'report') exportFormat.value = 'csv';
    }

    const exportExtension = computed(() => ({ csv: 'csv', md: 'md', report: 'txt' })[exportFormat.value]);
    const exportFilename = computed(() =>
      `${(session.image?.name || 'spectrum').replace(/[^\w.-]+/g, '-')}-${exportContent.value}.${exportExtension.value}`);

    async function copyExport() {
      try {
        await navigator.clipboard.writeText(exportText.value);
        toast('Copied.');
      } catch {
        toast('Copying was blocked. Select the text in the preview and copy it instead.');
      }
    }

    let downloads = null;
    window.claude?.use?.('downloads').then((namespace) => {
      downloads = namespace;
      canDownload.value = !!namespace;
    });

    async function downloadExport() {
      const filename = exportFilename.value;
      const data = exportText.value;
      if (!downloads) return downloadWithLink(filename, data);
      try {
        await downloads.save({ filename, data });
      } catch (error) {
        if (error?.code !== 'declined') toast('The download did not go through. Use Copy instead.');
      }
    }

    // -----------------------------------------------------------------------
    // Sidebar width: drag the divider; double-click it to reset.

    function startResize(event) {
      event.preventDefault();
      const move = (moveEvent) => {
        const width = window.innerWidth - moveEvent.clientX;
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
    const resetSidebar = () => { settings.sidebarWidth = 340; };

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
    const toggleSidebar = () => { settings.sidebarOpen = !settings.sidebarOpen; };
    const hasCanvas = computed(() => !!session.image && !['import', 'export'].includes(session.step));
    // Matches PlotCanvas.rulersVisible: rulers are drawn while editing baseline anchors or peaks.
    const rulersShown = computed(() => settings.showRulers && ['baseline', 'peaks'].includes(session.step));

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
      if (typing || settingsDialog.value?.open || confirmDialog.value?.open || ui.grabbing) return;
      const command = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();
      if (command && event.key === '\\') { event.preventDefault(); return toggleSidebar(); }
      if (command && key === 'z') { event.preventDefault(); return event.shiftKey ? redo() : undo(); }
      if (command && key === 'y') { event.preventDefault(); return redo(); }
      if (session.step !== 'peaks' && session.step !== 'baseline') return;
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteItems(ui.selection); }
      if (command && key === 'a') { event.preventDefault(); select((session[itemsKey()] ?? []).map((item) => item.id)); }
      if (event.key === 'Escape') select([]);
    });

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
          addItem, select, toggleSelected,
          dragEnded: () => activeHistory.value?.commit(),
        },
        loupe: loupe.value,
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
      resetHistories();
      showStep();
      startAutosave();

      watch(() => session.axes.x, () => scheduleCommit('x'), { deep: true });
      watch(() => session.axes.y, () => scheduleCommit('y'), { deep: true });
      watch(() => session.points, () => scheduleCommit('peaks'), { deep: true });
      watch(() => session.corners, () => scheduleCommit('frame'), { deep: true });
      watch(() => session.baseline, () => scheduleCommit('baseline'), { deep: true });
      watch([session, ui, settings, models], () => plotCanvas.render(), { deep: true });
      watch(() => [settings.marginPercent, settings.showRulers], () => showStep());
    });

    return {
      // refs
      canvasHost, loupe, fileInput, settingsDialog, confirmDialog,
      // state
      session, settings, ui, models, rows, baselineRows, busy, dragOver, frameError, exportFormat, exportContent, exportText,
      exportFilename, exportExtension, canDownload, xUnit, yUnit, calibrated, currentAxis, confirmState,
      activeHistory,
      // constants
      STEPS, X_UNITS, Y_UNITS, SCALE_OPTIONS, INTENSITIES, WIDTHS,
      // actions
      goTo, canEnter, onFileChosen, onDrop, useSample, fit, zoomIn, zoomOut, zoomPercent, scrollTabs, toggleSidebar, hasCanvas, rulersShown, answerConfirm,
      isSelected, clickRow, deleteItems, setPeakField, selectedPoints, commonValue, flagState, setSelectedField, toggleSelectedFlag, setExportContent, sortBy, sortMark, undo, redo,
      EXPORT_COLUMNS, isLastColumn,
      tickName, tickUsed, isActiveTick, axisQuantity, placeholder, fitLevel, fitWarning,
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

function downloadWithLink(filename, text) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

const app = createApp(App);
app.mount('#app');
window.irPeakPicker = { session, ui, settings }; // handy for debugging in the console
