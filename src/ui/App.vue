<script setup lang="ts">
// The app's frame: the step tabs, the work area (canvas and sidebar) and the Settings dialog.
// The canvas fills the work area and everything else floats over it (frosted .glass cards),
// except on Export, where the sidebar docks beside the preview. See docs/DESIGN.md.
import { computed, onUnmounted, ref } from 'vue';
import { settings } from '../state/settings';
import { ui } from '../state/ui';
import CanvasStage from './components/CanvasStage.vue';
import SettingsDialog from './components/SettingsDialog.vue';
import SideBar from './components/SideBar.vue';
import TopBar from './components/TopBar.vue';
import { covered, hasCanvas, isNarrow, rulersShown, sidebarDocked } from './composables/layout';
import { listenForPaste } from './composables/importing';
import { listenForShortcuts } from './composables/keyboard';
import { useTheme } from './composables/theme';

const settingsDialog = ref<InstanceType<typeof SettingsDialog> | null>(null);

useTheme();
const stops = [listenForShortcuts(), listenForPaste()];
onUnmounted(() => stops.forEach((stop) => stop()));

const workClasses = computed(() => ({
  floating: !sidebarDocked.value,
  docked: sidebarDocked.value,
  'side-open': settings.sidebarOpen,
  'clear-rulers': rulersShown.value && hasCanvas.value,
}));

// The stylesheet keeps the floating controls clear of the sidebar with these; the canvas uses the same numbers.
const workStyle = computed(() => ({
  '--side-w': `${settings.sidebarWidth}px`,
  '--cover-right': `${covered.value.right}px`,
  '--cover-bottom': `${covered.value.bottom}px`,
}));
</script>

<template>
  <div class="app" :class="{ narrow: isNarrow }">
    <TopBar @open-settings="settingsDialog?.open()" />
    <main class="work" :class="workClasses" :style="workStyle">
      <CanvasStage />
      <SideBar v-if="settings.sidebarOpen" />
    </main>
    <SettingsDialog ref="settingsDialog" />
    <div v-if="ui.toast" class="toast" role="status">{{ ui.toast }}</div>
  </div>
</template>
