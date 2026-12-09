<script setup lang="ts">
// Peaks: the list, sortable, with each peak's descriptors; and an editor for every selected peak at once.
import { computed, nextTick, ref, watch } from 'vue';
import { assignmentGroup, assignmentLabel } from '../../domain/assignments';
import { INTENSITIES, WIDTHS } from '../../domain/baseline';
import type { PeakRow } from '../../domain/peaks';
import { formatX, formatY, rows, xUnit, yUnit } from '../../state/derived';
import { commit } from '../../state/history';
import { goTo } from '../../state/navigation';
import { session } from '../../state/session';
import { highlightAtoms, isSelected, openAssignments, ui } from '../../state/ui';
import StructureCard from '../components/StructureCard.vue';
import { useListSelection } from '../composables/list-selection';
import { atomsOf } from '../composables/structure';
import NextStep from './NextStep.vue';

type Field = 'intensity' | 'width' | 'shoulder' | 'split';

const table = ref<HTMLElement | null>(null);
const clickRow = useListSelection(() => rows.value.map((row) => row.id));

/** Set a descriptor on one peak. */
function setField(id: number, field: Field, value: string | boolean) {
  const point = session.points.find((p) => p.id === id);
  if (point) (point as unknown as Record<Field, unknown>)[field] = value === '' ? null : value;
}

/** Every assignment of a row, for its tooltip: "C=O stretch, aldehyde; C=O stretch, ester". */
const assignmentTitle = (row: PeakRow) => row.assignments.map(({ entry }) => assignmentLabel(entry)).join('; ');

/** Highlight the groups of a row's assignments in the expected compound's drawing. */
const highlightRow = (row: PeakRow) => highlightAtoms([...new Set(row.assignments.flatMap(({ entry }) => atomsOf(entry.id)))]);

const selectValue = (event: Event) => (event.target as HTMLSelectElement).value;

function sortBy(key: 'x' | 'y') {
  if (session.sort.key === key) session.sort.dir = session.sort.dir === 'asc' ? 'desc' : 'asc';
  else session.sort = { key, dir: key === 'x' ? 'desc' : 'asc' };
}
const sortMark = (key: 'x' | 'y') => (session.sort.key === key ? (session.sort.dir === 'asc' ? '↑' : '↓') : '');

// Editing every selected peak at once.
const selectedPoints = computed(() => session.points.filter((point) => isSelected(point.id)));

/** The value all selected peaks share for a field, or 'mixed'. */
function commonValue(field: 'intensity' | 'width') {
  const values = new Set(selectedPoints.value.map((point) => point[field] ?? ''));
  return values.size === 1 ? [...values][0] : 'mixed';
}

/** 'on', 'off' or 'mixed' for a yes/no field across the selected peaks. */
function flagState(field: 'shoulder' | 'split') {
  const on = selectedPoints.value.filter((point) => point[field]).length;
  return on === 0 ? 'off' : on === selectedPoints.value.length ? 'on' : 'mixed';
}

/** Set a field on every selected peak, as one undo step. */
function setSelected(field: Field, value: string | boolean) {
  for (const point of selectedPoints.value) setField(point.id, field, value);
  commit('peaks');
}

/** Turn a flag on for all selected peaks, or off if every one already has it. */
const toggleSelectedFlag = (field: 'shoulder' | 'split') => setSelected(field, flagState(field) !== 'on');

const label = (row: PeakRow) => formatX(row.x);

// Keep the selected row in view when a peak is picked on the graph.
watch(() => ui.selection.at(-1), (id) => nextTick(() => {
  table.value?.querySelector(`[data-peak="${id}"]`)?.scrollIntoView({ block: 'nearest' });
}));
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>Peaks <span class="count">{{ session.points.length }}</span></h2>
    </div>
    <p>Double-click each peak on the spectrum. Set its width and notes in the list, or select several peaks to edit them together.</p>
    <p v-if="!session.baseline?.length" class="callout info">Intensity is rated automatically once a baseline is marked. <button class="link" @click="goTo('baseline')">Go to Baseline</button></p>

    <StructureCard />

    <table ref="table" class="peaks">
      <thead>
        <tr>
          <th><button class="sort" :title="`${xUnit.quantity} (${xUnit.label})`" @click="sortBy('x')">{{ xUnit.label }} <span class="arrow">{{ sortMark('x') }}</span></button></th>
          <th><button class="sort" :title="`${yUnit.quantity} (${yUnit.label})`" @click="sortBy('y')">{{ yUnit.label }} <span class="arrow">{{ sortMark('y') }}</span></button></th>
          <th class="text" title="Strong, medium or weak. 'auto' is worked out from the baseline.">Intensity</th>
          <th class="text">Width</th>
          <th class="text" title="Shoulder / split (doublet)">Notes</th>
          <th class="text" title="Suggested from reference tables: double-click a peak, or click here. A peak can have several; the first is the main one.">Assignment</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id" :data-peak="row.id" :class="{ selected: isSelected(row.id) }" @click="clickRow(row.id, $event)">
          <td class="num">{{ formatX(row.x) }}</td>
          <td class="num">{{ formatY(row.y) }}</td>
          <td class="pick" @click.stop>
            <select :aria-label="`Intensity of peak at ${label(row)}`" :class="{ auto: !row.intensityChoice }"
                    :value="row.intensityChoice" @change="setField(row.id, 'intensity', selectValue($event))">
              <option value="">{{ row.autoIntensity ?? '–' }} auto</option>
              <option v-for="level in INTENSITIES" :key="level.id" :value="level.id">{{ level.id }}</option>
            </select>
          </td>
          <td class="pick" @click.stop>
            <select :aria-label="`Width of peak at ${label(row)}`" :value="row.width" @change="setField(row.id, 'width', selectValue($event))">
              <option value="">–</option>
              <option v-for="width in WIDTHS" :key="width.id" :value="width.id">{{ width.label }}</option>
            </select>
          </td>
          <td class="flags" @click.stop>
            <button class="flag" :class="{ on: row.shoulder }" :aria-pressed="row.shoulder" title="Shoulder" @click="setField(row.id, 'shoulder', !row.shoulder)">sh</button>
            <button class="flag" :class="{ on: row.split }" :aria-pressed="row.split" title="Split (doublet)" @click="setField(row.id, 'split', !row.split)">split</button>
          </td>
          <td class="assign-cell" @click.stop>
            <button v-if="row.assignments.length" class="assign-label" :title="`${assignmentTitle(row)}. Click to change.`" @click="openAssignments(row.id)"
                    @mouseenter="highlightRow(row)" @mouseleave="highlightAtoms([])" @focus="highlightRow(row)" @blur="highlightAtoms([])">
              {{ assignmentGroup(row.assignments[0].entry) }}<span>{{ row.assignments[0].entry.compound }}</span>
              <span v-if="row.assignments.length > 1" class="more">+{{ row.assignments.length - 1 }} more</span>
            </button>
            <button v-else class="flag assign-add" title="Suggest an assignment" aria-label="Suggest an assignment" @click="openAssignments(row.id)">+</button>
          </td>
        </tr>
        <tr v-if="!rows.length"><td colspan="6" class="empty-state">No peaks yet. Double-click the spectrum to add one.</td></tr>
      </tbody>
    </table>
    <p v-if="rows.length > 1" class="help">Ctrl+click a row to add it to the selection; Shift+click selects a range.</p>

    <div v-if="selectedPoints.length" class="editor sticky">
      <div class="editor-head">
        <b>{{ selectedPoints.length }} {{ selectedPoints.length === 1 ? 'peak' : 'peaks' }} selected</b>
      </div>
      <div class="bulk-row">
        <label for="bulk-intensity">Intensity
          <select id="bulk-intensity" :value="commonValue('intensity')" @change="setSelected('intensity', selectValue($event))">
            <option value="mixed" disabled hidden>mixed</option>
            <option value="">auto</option>
            <option v-for="level in INTENSITIES" :key="level.id" :value="level.id">{{ level.label }}</option>
          </select>
        </label>
        <label for="bulk-width">Width
          <select id="bulk-width" :value="commonValue('width')" @change="setSelected('width', selectValue($event))">
            <option value="mixed" disabled hidden>mixed</option>
            <option value="">–</option>
            <option v-for="width in WIDTHS" :key="width.id" :value="width.id">{{ width.label }}</option>
          </select>
        </label>
        <div class="bulk-flags" role="group" aria-label="Notes">
          <span>Notes</span>
          <div>
            <button class="flag" :class="flagState('shoulder')" :aria-pressed="flagState('shoulder') === 'on'" title="Shoulder: on for all selected, or off if all have it" @click="toggleSelectedFlag('shoulder')">sh</button>
            <button class="flag" :class="flagState('split')" :aria-pressed="flagState('split') === 'on'" title="Split: on for all selected, or off if all have it" @click="toggleSelectedFlag('split')">split</button>
          </div>
        </div>
      </div>
    </div>
    <NextStep />
  </section>
</template>
