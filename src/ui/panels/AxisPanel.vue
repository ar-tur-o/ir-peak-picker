<script setup lang="ts">
// X axis and Y axis: the unit, the scale, and the value at each tick.
import { computed } from 'vue';
import { fitWarning, SCALE_OPTIONS, usesMiddleTick } from '../../domain/axis';
import { X_UNITS, Y_UNITS } from '../../domain/units';
import type { AxisId } from '../../domain/types';
import { currentStep, models, xUnit, yUnit } from '../../state/derived';
import { session } from '../../state/session';
import { settings } from '../../state/settings';
import { setActiveTick, ui } from '../../state/ui';
import NextStep from './NextStep.vue';

const axis = computed<AxisId>(() => currentStep.value.axis ?? 'x');
const calibration = computed(() => session.axes[axis.value]);
const model = computed(() => models.value[axis.value]);
const warning = computed(() => fitWarning(model.value));
const quantity = computed(() => (axis.value === 'x' ? xUnit.value : yUnit.value).quantity);
const units = computed(() => (axis.value === 'x' ? X_UNITS : Y_UNITS));

const used = (index: number) => index !== 1 || usesMiddleTick(calibration.value.scale, settings.checkTick);
const isActive = (index: number) => ui.activeTick?.axis === axis.value && ui.activeTick.index === index;

function tickName(index: number) {
  if (index !== 1) return index === 0 ? 'First tick' : 'Last tick';
  const scale = calibration.value.scale;
  if (scale === 'piecewise') return 'Break point';
  return scale && settings.checkTick ? 'Check tick' : 'Middle tick';
}

const EXAMPLES: Record<string, [number, number, number]> = {
  'cm-1': [4000, 2000, 400], um: [2.5, 5, 25], pctT: [0, 50, 100], T: [0, 0.5, 1], A: [0, 1, 2],
};
const placeholder = (index: number) => (used(index) ? `e.g. ${EXAMPLES[calibration.value.unit]?.[index] ?? ''}` : 'Piecewise only');
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>{{ currentStep.label }}</h2>
      <span class="subtitle">{{ quantity }}</span>
    </div>
    <p>Drag each tick line onto a labeled tick mark, then type the value printed there. Use two ticks near the ends of the axis<template v-if="used(1)"> and one near the center</template>.</p>

    <div class="pair">
      <label :for="`unit-${axis}`">Unit
        <select :id="`unit-${axis}`" v-model="calibration.unit">
          <option v-for="unit in units" :key="unit.id" :value="unit.id">{{ unit.label }}</option>
        </select>
      </label>
      <label :for="`scale-${axis}`">Scale
        <select :id="`scale-${axis}`" v-model="calibration.scale" :class="{ unset: !calibration.scale }">
          <option :value="null" disabled>Choose…</option>
          <option v-for="option in SCALE_OPTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
        </select>
      </label>
    </div>
    <p v-if="!calibration.scale" class="help">Pick the scale the axis is printed with. If the spacing between labels changes partway (often at 2000 cm⁻¹), choose piecewise linear.</p>
    <p v-else-if="calibration.scale === 'piecewise'" class="help">Put the middle tick exactly where the scale changes (often 2000 cm⁻¹).</p>

    <div class="ticks">
      <label v-for="(tick, i) in calibration.ticks" :key="i" :for="`tick-${axis}-${i}`"
             class="tick" :class="{ active: isActive(i), unused: !used(i) }">
        <span>{{ tickName(i) }}</span>
        <input :id="`tick-${axis}-${i}`" v-model.number="tick.value" type="number" step="any" inputmode="decimal"
               :disabled="!used(i)" :placeholder="placeholder(i)" @focus="setActiveTick({ axis, index: i })">
      </label>
    </div>
    <p v-if="calibration.scale === 'linear' || calibration.scale === 'log'" class="help">
      <template v-if="settings.checkTick">The outer ticks set the scale. The check tick, on a labeled tick near the center, tests that {{ calibration.scale === 'log' ? 'a log' : 'a linear' }} scale is the right choice.</template>
      <template v-else>The outer ticks set the scale. The check tick is turned off in Settings, so a wrong scale choice won't be caught.</template>
    </p>

    <div v-if="warning" class="callout warning" role="alert">
      <b>Poor fit</b>
      {{ warning }}
    </div>
    <p v-else class="callout" :class="model.ok ? 'success' : 'info'">{{ model.message }}</p>

    <NextStep />
  </section>
</template>
