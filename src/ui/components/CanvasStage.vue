<script setup lang="ts">
// The work area's main part: the canvas, and the cards pinned over its corners. On Import a
// drop zone takes its place; on Export, the preview.
import { onMounted, onUnmounted, ref } from 'vue';
import { currentStep } from '../../state/derived';
import { settings } from '../../state/settings';
import { ui } from '../../state/ui';
import { hasCanvas, isNarrow, rulersShown, sidebarDocked, toggleSidebar } from '../composables/layout';
import { mountCanvas } from '../workspace';
import AssignMenu from './AssignMenu.vue';
import CanvasToolbar from './CanvasToolbar.vue';
import ControlsDock from './ControlsDock.vue';
import DropZone from './DropZone.vue';
import ExportPreview from './ExportPreview.vue';

const host = ref<HTMLElement | null>(null);
const loupe = ref<HTMLCanvasElement | null>(null);

let unmount: (() => void) | undefined;
onMounted(() => { unmount = mountCanvas({ host: host.value!, loupe: loupe.value! }); });
onUnmounted(() => unmount?.());
</script>

<template>
  <section class="stage">
    <div ref="host" class="canvas-host"></div>
    <canvas ref="loupe" class="loupe" hidden></canvas>

    <DropZone v-if="currentStep.id === 'import'" />
    <ExportPreview v-if="currentStep.id === 'export'" />

    <template v-if="hasCanvas">
      <CanvasToolbar :class="{ 'clear-rulers': rulersShown }" />
      <ControlsDock v-if="!ui.magnifying" :class="{ 'clear-rulers': rulersShown }" />
    </template>

    <!-- Pinned top right, where the open sidebar's × sits: shows the sidebar again. In narrow windows the sidebar
         is a sheet along the bottom, so its × is far from here: the button stays and toggles it. -->
    <button v-if="!sidebarDocked && (isNarrow || !settings.sidebarOpen)" class="tool glass show-side"
            :class="{ 'clear-rulers': rulersShown && hasCanvas, on: settings.sidebarOpen }" :aria-pressed="isNarrow ? settings.sidebarOpen : undefined"
            :title="`${settings.sidebarOpen ? 'Hide' : 'Show'} the sidebar (Ctrl+\\)`" :aria-label="`${settings.sidebarOpen ? 'Hide' : 'Show'} the sidebar`" @click="toggleSidebar">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="1.5" y="2.5" width="13" height="11" rx="1.5" fill="none" stroke="currentColor" /><rect x="10" y="3" width="4" height="10" fill="currentColor" /></svg>
    </button>

    <AssignMenu v-if="ui.assignFor !== null" :host="host" />

    <p v-if="ui.cropping !== null" class="canvas-chip">Cropping. Drag the handles or the picture; Enter or a click outside finishes.</p>
    <p v-if="ui.gesture === 'grab'" class="canvas-chip">Moving {{ ui.selection.length }}. Click or Enter drops it; Esc cancels.</p>
    <p v-if="ui.busy" class="canvas-chip">{{ ui.busy }}</p>
  </section>
</template>
