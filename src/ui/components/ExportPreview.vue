<script setup lang="ts">
// Export: a large preview in place of the canvas. For the image it is a stack of canvases,
// one per layer (see render/export-image.ts): the Show checkboxes only hide or show a layer,
// and a layer is drawn again only when what's on it changes. The PNG itself is made on Copy
// or Download.
import { onUnmounted, ref, watch } from 'vue';
import { IMAGE_LAYERS, renderLayer, visibleLayers, type ImageLayer } from '../../render/export-image';
import { plotImage } from '../../state/scan';
import { settings } from '../../state/settings';
import { toast } from '../../state/ui';
import { copyReferences, exportFormat, exportText, imageInput, referencesText } from '../composables/exporting';

const stack = ref<HTMLElement | null>(null);
const layers = new Map<ImageLayer, { key: string; canvas: HTMLCanvasElement }>();
let job = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

/** About the screen's resolution, kept to a few megapixels a layer. */
function previewScale(width: number, height: number) {
  return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(3e6 / (width * height)));
}

async function refresh() {
  const input = imageInput.value;
  const plotKey = plotImage.value?.key;
  if (exportFormat.value !== 'png' || !input || !plotKey) return;
  const current = ++job;
  const scale = previewScale(input.layout.width, input.layout.height);
  // What each layer depends on; a layer whose key is unchanged is kept as it is.
  const keys: Record<ImageLayer, unknown[]> = {
    plot: [plotKey, scale],
    baseline: [plotKey, scale, input.baseline, input.margin],
    markup: [plotKey, scale, input.markup],
    markers: [plotKey, scale, input.peaks.map(({ u, v }) => [u, v])],
    labels: [plotKey, scale, input.peaks],
  };
  try {
    for (const name of IMAGE_LAYERS) {
      const key = JSON.stringify(keys[name]);
      if (layers.get(name)?.key === key) continue;
      const canvas = await renderLayer(name, input, scale);
      if (current !== job) return; // a newer refresh is on its way
      canvas.removeAttribute('style'); // Konva's own sizing; the stylesheet places the layers
      canvas.className = 'export-layer';
      canvas.dataset.layer = name;
      layers.set(name, { key, canvas });
    }
  } catch (error) {
    toast((error as Error).message);
  }
  mount();
}

/** Put the layer canvases in the preview element and show the chosen ones. */
function mount() {
  const element = stack.value;
  if (!element) return;
  IMAGE_LAYERS.forEach((name, index) => {
    const canvas = layers.get(name)?.canvas;
    if (canvas && element.children[index] !== canvas) element.insertBefore(canvas, element.children[index] ?? null);
  });
  while (element.children.length > IMAGE_LAYERS.length) element.lastChild!.remove();
  showLayers();
}

function showLayers() {
  const shown = new Set(visibleLayers(settings.exportImage));
  for (const [name, { canvas }] of layers) canvas.hidden = !shown.has(name);
}

watch([exportFormat, imageInput], () => {
  clearTimeout(timer);
  timer = setTimeout(refresh, 150);
}, { immediate: true });
// The preview element is new each time the Image format is shown.
watch(stack, (element) => { if (element) mount(); });
// Showing and hiding layers needs no drawing.
watch(() => visibleLayers(settings.exportImage).join(), showLayers);
onUnmounted(() => { clearTimeout(timer); job++; });
</script>

<template>
  <div class="export-view">
    <div v-if="exportFormat === 'png'" ref="stack" class="export-image" role="img" aria-label="Preview of the exported image"></div>
    <template v-else>
      <pre class="export-preview text-box">{{ exportText }}</pre>
      <section v-if="referencesText" class="export-references" aria-labelledby="references-title">
        <div class="export-references-head">
          <h3 id="references-title">References</h3>
          <button title="Copy the references to the clipboard" @click="copyReferences">Copy</button>
        </div>
        <pre class="references-text text-box">{{ referencesText }}</pre>
      </section>
    </template>
  </div>
</template>
