<script setup lang="ts">
// The sidebar: the current step's panel. It floats over the canvas's right edge (closed with
// its ×) except on Export, where it docks beside the preview. Its left edge resizes it.
import { onMounted, onUnmounted, ref, type Component } from 'vue';
import type { StepId } from '../../config/steps';
import { session } from '../../state/session';
import { ui } from '../../state/ui';
import { isNarrow, resetSidebar, setSheetHeight, sidebarDocked, startSidebarResize, toggleSidebar } from '../composables/layout';
import AxisPanel from '../panels/AxisPanel.vue';
import BaselinePanel from '../panels/BaselinePanel.vue';
import ExportPanel from '../panels/ExportPanel.vue';
import FramePanel from '../panels/FramePanel.vue';
import ImportPanel from '../panels/ImportPanel.vue';
import MarkupPanel from '../panels/MarkupPanel.vue';
import PeaksPanel from '../panels/PeaksPanel.vue';

const PANELS: Record<StepId, Component> = {
  import: ImportPanel, frame: FramePanel, xaxis: AxisPanel, yaxis: AxisPanel,
  baseline: BaselinePanel, peaks: PeaksPanel, markup: MarkupPanel, export: ExportPanel,
};

// In narrow windows the sidebar is a sheet over the bottom of the canvas: the canvas needs its height.
const aside = ref<HTMLElement | null>(null);
const observer = new ResizeObserver(([entry]) => setSheetHeight(entry.borderBoxSize[0]?.blockSize ?? entry.contentRect.height));
onMounted(() => observer.observe(aside.value!));
onUnmounted(() => {
  observer.disconnect();
  setSheetHeight(0);
});
</script>

<template>
  <div v-if="!isNarrow" class="resizer" role="separator" aria-orientation="vertical" aria-label="Resize sidebar"
       title="Drag to resize. Double-click to reset." @pointerdown="startSidebarResize" @dblclick="resetSidebar"></div>
  <aside ref="aside" class="side" :class="{ glass: !sidebarDocked, sheet: isNarrow }">
    <button v-if="!sidebarDocked" class="close side-close" title="Hide the sidebar (Ctrl+\)" aria-label="Hide the sidebar" @click="toggleSidebar">×</button>
    <div class="side-body">
      <!-- Every panel: title, instructions, content (help under each field), status callouts, then the next step. -->
      <component :is="PANELS[session.step]" :key="session.step" />
      <p v-if="!ui.storageAvailable" class="callout warning">This browser isn't saving your work, so it will be lost when the tab closes. Export before you leave.</p>
      <p class="ai-note">This app was generated with AI (Claude, by Anthropic). Check peak positions and intensities against the original spectrum before relying on them.</p>
    </div>
  </aside>
</template>
