<script setup lang="ts">
// Pinned bottom left: what the canvas responds to in this step. Open, it is a card closed
// with ×; closed, a Controls button in the same corner. Clicks pass through the card.
import { computed } from 'vue';
import { COMMON_CONTROLS } from '../../config/steps';
import { currentStep } from '../../state/derived';
import { controlsShown, toggleControls } from '../composables/layout';

/** '[Space]+drag' as parts: { key: 'Space' }, { text: '+drag' }. */
const parts = (how: string) => how.split(/(\[[^\]]+\])/).filter(Boolean)
  .map((part) => (part.startsWith('[') ? { key: part.slice(1, -1) } : { text: part }));

const rows = computed(() => [...currentStep.value.controls, ...COMMON_CONTROLS]
  .map(({ action, how }) => ({ action, parts: parts(how) })));
</script>

<template>
  <div class="controls-dock">
    <div v-if="controlsShown" class="controls-card glass">
      <button class="close" title="Hide the controls (?)" aria-label="Hide the controls" @click="toggleControls">×</button>
      <dl aria-label="Controls">
        <template v-for="row in rows" :key="row.action">
          <dt>{{ row.action }}</dt>
          <dd><template v-for="(part, i) in row.parts" :key="i"><kbd v-if="part.key">{{ part.key }}</kbd><template v-else>{{ part.text }}</template></template></dd>
        </template>
      </dl>
    </div>
    <button v-else class="tool text glass" title="Show the controls (?)" @click="toggleControls">Controls</button>
  </div>
</template>
