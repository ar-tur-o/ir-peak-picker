<script setup lang="ts">
// Settings: app-wide preferences. They edit `settings` directly; autosave stores them.
import { ref } from 'vue';
import { SCALE_OPTIONS } from '../../domain/axis';
import { X_UNITS, Y_UNITS } from '../../domain/units';
import { settings, THEMES } from '../../state/settings';

const dialog = ref<HTMLDialogElement | null>(null);
const close = () => dialog.value?.close();

defineExpose({ open: () => dialog.value?.showModal() });
</script>

<template>
  <dialog ref="dialog" class="modal" @click.self="close">
    <form method="dialog" @submit.prevent="close">
      <h2>Settings</h2>

      <h3>Appearance</h3>
      <span id="theme-label" class="label-text">Theme</span>
      <div class="segmented wide" role="group" aria-labelledby="theme-label">
        <button v-for="option in THEMES" :key="option.id" type="button" :class="{ on: settings.theme === option.id }"
                :aria-pressed="settings.theme === option.id" @click="settings.theme = option.id">{{ option.label }}</button>
      </div>
      <p class="help">Device follows your system's light or dark setting.</p>

      <h3>Defaults for new spectra</h3>
      <div class="pair">
        <label for="set-x-unit">Default X unit
          <select id="set-x-unit" v-model="settings.xUnit">
            <option v-for="unit in X_UNITS" :key="unit.id" :value="unit.id">{{ unit.quantity }} ({{ unit.label }})</option>
          </select>
        </label>
        <label for="set-y-unit">Default Y unit
          <select id="set-y-unit" v-model="settings.yUnit">
            <option v-for="unit in Y_UNITS" :key="unit.id" :value="unit.id">{{ unit.quantity }} ({{ unit.label }})</option>
          </select>
        </label>
      </div>
      <div class="pair">
        <label for="set-x-scale">Default X scale
          <select id="set-x-scale" v-model="settings.xScale">
            <option :value="null">None (choose each time)</option>
            <option v-for="option in SCALE_OPTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
          </select>
        </label>
        <label for="set-y-scale">Default Y scale
          <select id="set-y-scale" v-model="settings.yScale">
            <option :value="null">None (choose each time)</option>
            <option v-for="option in SCALE_OPTIONS" :key="option.id" :value="option.id">{{ option.label }}</option>
          </select>
        </label>
      </div>
      <p class="help">These apply to new spectra. Change the current spectrum's units and scales in the axis tabs.</p>
      <div class="pair">
        <label for="set-x-dec">X decimals
          <input id="set-x-dec" v-model.number="settings.xDecimals" type="number" min="0" max="4">
        </label>
        <label for="set-y-dec">Y decimals
          <input id="set-y-dec" v-model.number="settings.yDecimals" type="number" min="0" max="4">
        </label>
      </div>

      <h3>Calibration fit</h3>
      <label class="check" for="set-check-tick">
        <input id="set-check-tick" v-model="settings.checkTick" type="checkbox"> Check linear and log axes with a middle tick
      </label>
      <p class="help">The check tick catches a wrongly chosen scale. Piecewise axes always use the middle tick as their break point.</p>

      <h3>Peak intensity</h3>
      <p class="help">Measured as absorbance above the baseline, as a share of the strongest peak.</p>
      <div class="pair">
        <label for="set-strong">Strong at or above (%)
          <input id="set-strong" v-model.number="settings.strongPercent" type="number" min="0" max="100" step="5">
        </label>
        <label for="set-weak">Weak below (%)
          <input id="set-weak" v-model.number="settings.weakPercent" type="number" min="0" max="100" step="5">
        </label>
      </div>

      <h3>View</h3>
      <label for="set-margin">Margin around the plot: {{ settings.marginPercent }}%
        <input id="set-margin" v-model.number="settings.marginPercent" type="range" min="0" max="30" step="1">
      </label>
      <label class="check" for="set-labels"><input id="set-labels" v-model="settings.showLabels" type="checkbox"> Label peaks on the graph</label>
      <label class="check" for="set-rulers"><input id="set-rulers" v-model="settings.showRulers" type="checkbox"> Rulers</label>
      <label class="check" for="set-guides"><input id="set-guides" v-model="settings.showGuides" type="checkbox"> Guides through the cursor and selected points</label>
      <label class="check" for="set-baseline"><input id="set-baseline" v-model="settings.showBaselineInPeaks" type="checkbox"> Show the baseline while picking peaks</label>
      <label class="check" for="set-markup"><input id="set-markup" v-model="settings.showMarkupInPeaks" type="checkbox"> Show markup while picking peaks</label>

      <button class="primary block" type="submit">Done</button>
    </form>
  </dialog>
</template>
