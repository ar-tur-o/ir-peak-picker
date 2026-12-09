<script setup lang="ts">
// Import: drop a scan on the empty canvas, choose one, or try the sample.
import { ref } from 'vue';
import { goTo } from '../../state/navigation';
import { session } from '../../state/session';
import { openFile, openSample } from '../composables/importing';

const over = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

function onDrop(event: DragEvent) {
  over.value = false;
  openFile(event.dataTransfer?.files[0]);
}

function onChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  openFile(input.files?.[0]);
  input.value = '';
}
</script>

<template>
  <div class="dropzone" :class="{ over }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
    <div class="drop-card glass">
      <p class="drop-title">Drop a scanned IR spectrum here</p>
      <p><button class="primary" @click="fileInput?.click()">Choose an image…</button></p>
      <p class="help">Or paste one with Ctrl+V. PNG, JPEG or WebP; the image stays in this browser.</p>
      <p><button class="link" @click="openSample">Try it with a sample spectrum</button></p>
      <p v-if="session.image" class="callout info">
        A new image replaces “{{ session.image.name }}” and its peaks.
        <button class="link" @click="goTo('frame')">Back to it</button>
      </p>
      <input id="file-input" ref="fileInput" type="file" accept="image/*" hidden @change="onChosen">
    </div>
  </div>
</template>
