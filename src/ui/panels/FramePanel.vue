<script setup lang="ts">
import { frameError } from '../../state/derived';
import NextStep from './NextStep.vue';
</script>

<template>
  <section class="panel">
    <h2>Frame</h2>
    <p>Drag the four handles onto the corners of the plot box, where the axis lines meet. Use the plot frame, not the edge of the paper. A magnifier appears while you drag.</p>
    <p v-if="frameError" class="callout error" role="alert">{{ frameError }}</p>
    <NextStep />
  </section>
</template>
