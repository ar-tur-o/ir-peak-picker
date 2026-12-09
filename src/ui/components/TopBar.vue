<script setup lang="ts">
// The app's name, a tab for each step, and the Settings button.
import { nextTick, ref, watch } from 'vue';
import { STEPS } from '../../config/steps';
import { canEnter } from '../../state/derived';
import { goTo } from '../../state/navigation';
import { session } from '../../state/session';

defineEmits<{ 'open-settings': [] }>();

const tabs = ref<HTMLElement | null>(null);

// A vertical mouse wheel over the tab row scrolls it sideways, the only way it scrolls.
function scrollTabs(event: WheelEvent) {
  const row = tabs.value;
  if (!row || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return; // trackpads already scroll sideways
  if (row.scrollWidth <= row.clientWidth) return;
  event.preventDefault();
  row.scrollLeft += event.deltaY;
}

// Keep the current tab in view when the row scrolls.
watch(() => session.step, () => nextTick(() => {
  tabs.value?.querySelector('.step.current')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}));
</script>

<template>
  <header class="bar">
    <h1>IR Peak Picker</h1>
    <nav ref="tabs" class="steps" aria-label="Steps" @wheel="scrollTabs">
      <button v-for="(step, i) in STEPS" :key="step.id" class="step"
              :class="{ current: session.step === step.id }" :disabled="!canEnter(step.id)"
              :aria-current="session.step === step.id ? 'step' : undefined" @click="goTo(step.id)">
        <span class="step-num">{{ i + 1 }}</span>{{ step.label }}
      </button>
    </nav>
    <button class="ghost" @click="$emit('open-settings')">Settings</button>
  </header>
</template>
