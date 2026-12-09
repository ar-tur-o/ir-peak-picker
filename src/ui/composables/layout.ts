// Where things go on screen: whether the sidebar floats or docks, how much of the canvas it
// covers, and which floating controls show. Shared by the whole app (one instance).

import { computed, ref } from 'vue';
import { LAYOUT, NARROW_QUERY } from '../../config/layout';
import { currentStep } from '../../state/derived';
import { session } from '../../state/session';
import { resetSidebarWidth, settings } from '../../state/settings';

const narrowQuery = matchMedia(NARROW_QUERY);
const narrow = ref(narrowQuery.matches);
narrowQuery.addEventListener('change', () => { narrow.value = narrowQuery.matches; });

/** Narrow windows stack the sidebar under the canvas. */
export const isNarrow = computed(() => narrow.value);

/** Export docks the sidebar beside its preview (nothing there pans); other steps float it over the canvas. */
export const sidebarDocked = computed(() => currentStep.value.docksSidebar);

/** How much of the canvas's right edge the floating sidebar hides, in pixels (none when stacked). */
export const coveredRight = computed(() => (settings.sidebarOpen && !sidebarDocked.value && !narrow.value
  ? settings.sidebarWidth + 2 * LAYOUT.floatGap : 0));

/** The canvas is showing: a scan is loaded and the step draws on it. */
export const hasCanvas = computed(() => !!session.image && currentStep.value.canvas !== 'none');

/** Rulers along the canvas's top and left edges: the floating cards keep clear of them. */
export const rulersShown = computed(() => settings.showRulers && currentStep.value.rulers);

/** The controls card: as the user last left it, or by default shown unless the window is narrow. */
export const controlsShown = computed(() => settings.showControls ?? !narrow.value);

export function toggleControls() {
  settings.showControls = !controlsShown.value;
}

export function toggleSidebar() {
  settings.sidebarOpen = !settings.sidebarOpen;
}

/** Drag the sidebar's edge to resize it. */
export function startSidebarResize(event: PointerEvent) {
  event.preventDefault();
  const move = (moveEvent: PointerEvent) => {
    const width = window.innerWidth - moveEvent.clientX - (sidebarDocked.value ? 0 : LAYOUT.floatGap);
    const { minWidth, maxShare } = LAYOUT.sidebar;
    settings.sidebarWidth = Math.round(Math.min(window.innerWidth * maxShare, Math.max(minWidth, width)));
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

export const resetSidebar = resetSidebarWidth;
