<script setup lang="ts">
import { baselineRows, formatX, formatY, xUnit, yUnit } from '../../state/derived';
import { session } from '../../state/session';
import { isSelected } from '../../state/ui';
import { useListSelection } from '../composables/list-selection';
import NextStep from './NextStep.vue';

const clickRow = useListSelection(() => baselineRows.value.map((row) => row.id));
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>Baseline <span class="count">{{ session.baseline?.length ?? 0 }}</span></h2>
    </div>
    <p>Place anchors on the spectrum's baseline, the level it returns to between bands. The line runs straight between anchors and stays flat beyond the outer ones. Peak intensities are measured from it.</p>
    <table v-if="baselineRows.length" class="peaks anchors">
      <thead><tr><th>{{ xUnit.quantity }} ({{ xUnit.label }})</th><th>{{ yUnit.label }}</th></tr></thead>
      <tbody>
        <tr v-for="anchor in baselineRows" :key="anchor.id" :class="{ selected: isSelected(anchor.id) }" @click="clickRow(anchor.id, $event)">
          <td class="num">{{ formatX(anchor.x) }}</td>
          <td class="num">{{ formatY(anchor.y) }}</td>
        </tr>
      </tbody>
    </table>
    <p v-else class="empty-state">No baseline anchors yet. Double-click the spectrum to add one.</p>
    <p v-if="baselineRows.length > 1" class="help">Ctrl+click a row to add it to the selection; Shift+click selects a range.</p>
    <NextStep />
  </section>
</template>
