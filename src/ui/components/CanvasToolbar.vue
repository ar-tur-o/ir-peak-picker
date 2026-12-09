<script setup lang="ts">
// Pinned top left: undo, redo, zoom and fit.
import { computed } from 'vue';
import { canRedo, canUndo, redo, undo } from '../../state/history';
import { ui } from '../../state/ui';
import { fitView, zoomBy } from '../workspace';

const zoomPercent = computed(() => `${Math.round(ui.zoom * 100)}%`);
</script>

<template>
  <div class="canvas-tools glass" role="toolbar" aria-label="Canvas">
    <button class="tool" title="Undo (Ctrl+Z)" aria-label="Undo" :disabled="!canUndo" @click="undo">↶</button>
    <button class="tool" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" :disabled="!canRedo" @click="redo">↷</button>
    <span class="tool-gap"></span>
    <button class="tool" title="Zoom out (−)" aria-label="Zoom out" @click="zoomBy(0.8)">−</button>
    <span class="zoom-level" aria-live="polite">{{ zoomPercent }}</span>
    <button class="tool" title="Zoom in (+)" aria-label="Zoom in" @click="zoomBy(1.25)">+</button>
    <button class="tool" title="Recenter: fit the plot to the view (0)" aria-label="Recenter" @click="fitView">
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4"><path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5" /><circle cx="8" cy="8" r="1.6" fill="currentColor" stroke="none" /></svg>
    </button>
  </div>
</template>
