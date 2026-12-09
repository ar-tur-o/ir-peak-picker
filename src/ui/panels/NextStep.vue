<script setup lang="ts">
// The button at the bottom of a panel that moves on to the next step.
import { computed } from 'vue';
import { nextStep } from '../../config/steps';
import { canEnter } from '../../state/derived';
import { goTo } from '../../state/navigation';
import { session } from '../../state/session';

const next = computed(() => nextStep(session.step));
</script>

<template>
  <button v-if="next" class="primary block" :disabled="!canEnter(next.id)" @click="goTo(next.id)">{{ next.label }} →</button>
</template>
