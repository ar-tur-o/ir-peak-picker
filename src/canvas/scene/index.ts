// The scene: which parts are drawn in which step, each in its own group.
//
// Each part redraws on its own, only when something it reads changes: a part's draw runs
// inside a reactive effect, so the state it touches while drawing is exactly what it is
// watching. Dragging a peak redraws the peaks, not the markup or the baseline.

import Konva from 'konva';
import { effectScope, watchEffect } from 'vue';
import type { Step } from '../../config/steps';
import type { Settings } from '../../state/settings';
import type { Background } from '../context';
import type { SceneContext } from './context';
import { drawFrame } from './frame';
import { drawBaseline, drawPoints, drawSelectionBox } from './items';
import { drawMarkup } from './markup';
import { drawTicks } from './ticks';

interface Part {
  /** Whether the part is drawn in this step. */
  when(step: Step, settings: Readonly<Settings>): boolean;
  draw(group: Konva.Group, scene: SceneContext, step: Step): void;
}

const referenced = (step: Step) => step.id === 'peaks' || step.id === 'markup';

/** Bottom to top. */
const PARTS: readonly Part[] = [
  { when: (step) => step.canvas === 'scan', draw: (group, scene) => drawFrame(group, scene) },
  { when: (step) => !!step.axis, draw: (group, scene, step) => drawTicks(group, scene, step.axis!) },
  // Markup for reference while picking peaks, below everything else.
  { when: (step, settings) => step.id === 'peaks' && settings.showMarkupInPeaks, draw: (group, scene) => drawMarkup(group, scene, false) },
  {
    when: (step, settings) => step.id === 'baseline' || (referenced(step) && settings.showBaselineInPeaks),
    draw: (group, scene, step) => drawBaseline(group, scene, step.id === 'baseline'),
  },
  { when: referenced, draw: (group, scene, step) => drawPoints(group, scene, step.id === 'peaks') },
  { when: (step) => step.id === 'markup', draw: (group, scene) => drawMarkup(group, scene, true) },
  { when: (step) => !!step.items, draw: (group, scene) => drawSelectionBox(group, scene) },
];

/** Whether the canvas shows what `step` draws on yet: the step changes a moment before the background follows. */
function showing(step: Step, background: Background | null) {
  if (!background) return false;
  return step.canvas === 'plot' ? !!background.layout : step.canvas === 'scan' && !background.layout;
}

/** Draw the scene onto `layer` from now on. Returns a function that stops drawing. */
export function drawScene(layer: Konva.Layer, scene: SceneContext, version: () => number): () => void {
  const scope = effectScope();
  scope.run(() => {
    for (const part of PARTS) {
      const group = new Konva.Group();
      layer.add(group);
      watchEffect(() => {
        version();
        group.destroyChildren();
        const step = scene.read.step();
        if (showing(step, scene.background()) && part.when(step, scene.read.settings as Readonly<Settings>)) part.draw(group, scene, step);
        layer.batchDraw();
      });
    }
  });
  return () => scope.stop();
}
