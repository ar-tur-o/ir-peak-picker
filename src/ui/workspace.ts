// The canvas, wired to the app's state: what it reads, what it may change, and what it shows
// in each step. Components use the few commands exported here, never the canvas itself.

import { readonly, ref, shallowRef, watch } from 'vue';
import { createPlotCanvas, type CanvasElements, type PlotCanvas } from '../canvas/plot-canvas';
import type { Background, CanvasEdits, CanvasReads } from '../canvas/context';
import { plotToView } from '../domain/geometry';
import type { UV, XY } from '../domain/types';
import { currentStep, models } from '../state/derived';
import { addItemAt, currentItems, moveCorner, moveItems, moveTick, reshapeMarkup, selectedPositions } from '../state/items';
import { plotImage, scanImage } from '../state/scan';
import { session } from '../state/session';
import { settings } from '../state/settings';
import {
  closeAssignments, openAssignments, select, setActiveCorner, setActiveTick, setGesture, setMagnifying, setZoom,
  startCropping, stopCropping, toggleSelected, ui,
} from '../state/ui';
import { coveredRight, rulersShown } from './composables/layout';

const canvas = shallowRef<PlotCanvas | null>(null);

/** Bumped when the selected markup item's main field should take the focus (MarkupPanel watches it). */
export const markupFieldRequest = ref(0);

/** Select a markup item and put the cursor in its main field in the sidebar (double-clicking it does this). */
export function editMarkup(id: number) {
  select([id]);
  settings.sidebarOpen = true;
  markupFieldRequest.value++;
}

/** Crop an image: the canvas shows the whole picture with handles on the kept part. */
export function startCrop(id: number) {
  settings.sidebarOpen = true;
  startCropping(id);
}

const reads: CanvasReads = {
  session: readonly(session),
  settings: readonly(settings),
  ui,
  step: () => currentStep.value,
  models: () => models.value,
  items: () => currentItems(),
  coveredRight: () => coveredRight.value,
};

const edits: CanvasEdits = {
  moveCorner, moveTick, selectedPositions, moveItems, reshapeMarkup,
  addItemAt(at) {
    const added = addItemAt(at);
    if (added?.list === 'markup') editMarkup(added.id);
  },
  select, toggleSelected, setActiveCorner, setActiveTick, setGesture, setMagnifying, setZoom,
  closeAssignments, openAssignments, editMarkup, startCrop, stopCropping,
};

/** What the canvas shows in the current step. */
function background(): (Background & { rulers: boolean }) | null {
  const step = currentStep.value;
  const scan = scanImage.value;
  if (step.canvas === 'none' || !scan) return null;
  if (step.canvas === 'scan') return { image: scan, layout: null, rulers: false };
  const plot = plotImage.value;
  // Rulers change the room the plot is fitted into, so it is shown (and fitted) again when they do.
  return plot && { image: plot.canvas, layout: plot.layout, rulers: rulersShown.value };
}

/** Create the canvas in its elements, and show whatever the step calls for from now on. */
export function mountCanvas(elements: CanvasElements) {
  const created = createPlotCanvas(elements, reads, edits);
  canvas.value = created;
  const stop = watch(background, (view) => created.show(view), { immediate: true });
  return () => {
    stop();
    created.destroy();
    canvas.value = null;
  };
}

export const fitView = () => canvas.value?.fit();
export const zoomBy = (factor: number) => canvas.value?.zoomBy(factor);
export const clientPointOf = (id: number) => canvas.value?.clientPointOf(id) ?? null;
/** The middle of the visible plot, or of the plot itself if there is no canvas. */
export const viewCentrePlot = (): UV => canvas.value?.viewCentrePlot() ?? { u: 0.5, v: 0.5 };

/** For the end-to-end tests: positions on the canvas in client pixels. */
export const testHooks = {
  toClient: (world: XY) => canvas.value?.toClient(world) ?? null,
  plotToView: (u: number, v: number) => {
    const layout = plotImage.value?.layout;
    return layout ? plotToView(layout, u, v) : null;
  },
};
