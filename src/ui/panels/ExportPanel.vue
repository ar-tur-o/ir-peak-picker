<script setup lang="ts">
// Export: choose a format and its options; the preview fills the canvas area (ExportPreview).
import { computed } from 'vue';
import { columnLabels, type ColumnKey } from '../../domain/export-text';
import { rows, xUnit, yUnit } from '../../state/derived';
import { session } from '../../state/session';
import { settings } from '../../state/settings';
import { canDownload, copyExport, downloadExport, exportExtension, exportFilename, exportFormat, type ExportFormat } from '../composables/exporting';

const FORMATS: readonly { id: ExportFormat; label: string }[] = [
  { id: 'csv', label: 'CSV' }, { id: 'md', label: 'Markdown' }, { id: 'report', label: 'Report' }, { id: 'png', label: 'Image' },
];

const columns = computed(() => columnLabels(xUnit.value, yUnit.value));
/** The last ticked column can't be unticked: an export needs at least one. */
const isLastColumn = (key: ColumnKey) =>
  settings.exportColumns[key] && Object.values(settings.exportColumns).filter(Boolean).length === 1;
const sortedBy = computed(() => (session.sort.key === 'x' ? xUnit.value : yUnit.value).quantity.toLowerCase());
</script>

<template>
  <section class="panel">
    <h2>Export</h2>
    <p>Copy or download the peak list, or the straightened plot as an image.</p>
    <span id="format-label" class="label-text">Format</span>
    <div class="segmented wide" role="group" aria-labelledby="format-label">
      <button v-for="format in FORMATS" :key="format.id" :class="{ on: exportFormat === format.id }"
              :aria-pressed="exportFormat === format.id" @click="exportFormat = format.id">{{ format.label }}</button>
    </div>
    <template v-if="exportFormat === 'png'">
      <p class="help">A PNG of the straightened plot with its margin, so the axis labels are included. Rulers and guides are left out.</p>
      <fieldset class="columns">
        <legend>Show</legend>
        <label class="check" for="img-markers"><input id="img-markers" v-model="settings.exportImage.markers" type="checkbox"> Peak markers</label>
        <label class="check" for="img-peak-labels"><input id="img-peak-labels" v-model="settings.exportImage.peakLabels" type="checkbox"> Peak labels</label>
        <label class="check" for="img-baseline"><input id="img-baseline" v-model="settings.exportImage.baseline" type="checkbox"> Baseline</label>
        <label class="check" for="img-markup"><input id="img-markup" v-model="settings.exportImage.markup" type="checkbox"> Markup (text, images, structures)</label>
      </fieldset>
      <div class="pair">
        <label for="img-labels">Peak label text
          <select id="img-labels" v-model="settings.exportImage.labels" :disabled="!settings.exportImage.peakLabels">
            <option value="wavenumber">{{ xUnit.quantity }}</option>
            <option value="assignment">{{ xUnit.quantity }} and assignment</option>
          </select>
        </label>
        <label for="img-scale">Resolution
          <select id="img-scale" v-model.number="settings.exportImage.scale">
            <option :value="1">1× (the scan's size)</option>
            <option :value="2">2×</option>
            <option :value="3">3×</option>
          </select>
        </label>
      </div>
    </template>
    <p v-else class="help">
      {{ rows.length }} {{ rows.length === 1 ? 'peak' : 'peaks' }}, sorted by {{ sortedBy }}
      ({{ session.sort.dir === 'asc' ? 'ascending' : 'descending' }}) as in the Peaks tab.
      <template v-if="exportFormat === 'md'"> Columns are padded so the table lines up as plain text.</template>
      <template v-else-if="exportFormat === 'csv'"> Units are written in plain ASCII (cm^-1) so spreadsheets read them correctly.</template>
      <template v-else> The usual journal form: intensity (s, m, w), then width (br, sharp), then sh for shoulder and split.</template>
    </p>
    <fieldset v-if="exportFormat === 'csv' || exportFormat === 'md'" class="columns">
      <legend>Columns</legend>
      <label v-for="column in columns" :key="column.key" class="check" :for="`col-${column.key}`">
        <input :id="`col-${column.key}`" v-model="settings.exportColumns[column.key]" type="checkbox" :disabled="isLastColumn(column.key)">
        {{ column.label }}
      </label>
    </fieldset>
    <div class="stack-buttons">
      <button class="primary block" @click="copyExport">Copy to clipboard</button>
      <button v-if="canDownload" class="block" :title="exportFilename" @click="downloadExport">Download .{{ exportExtension }}</button>
    </div>
  </section>
</template>
