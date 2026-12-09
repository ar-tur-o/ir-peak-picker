<script setup lang="ts">
// The expected compound: a SMILES box, its drawing, and the check of the peaks against it.
// Hovering a hint highlights its group in the drawing.
import { computed, onUnmounted, ref, watch } from 'vue';
import { STRUCTURE_CHECK } from '../../config/structure';
import { assignmentGroup, formatBand, type CatalogueEntry } from '../../domain/assignments';
import type { MissingBand } from '../../domain/structure';
import { formatX, rows, xUnit } from '../../state/derived';
import { session } from '../../state/session';
import { highlightAtoms, select } from '../../state/ui';
import { retryStructure, structureCheck, structureStatus, structureSvg } from '../composables/structure';

const INPUT_SETTLE_MS = 400;

/** The box's text; it reaches the session once typing pauses, so RDKit isn't run on every key. */
const text = ref(session.expectedSmiles);
let timer: ReturnType<typeof setTimeout> | undefined;

function apply() {
  clearTimeout(timer);
  session.expectedSmiles = text.value.trim();
}
function onInput() {
  clearTimeout(timer);
  timer = setTimeout(apply, INPUT_SETTLE_MS);
}
function clear() {
  text.value = '';
  apply();
}
// A loaded session or an undo changes it from outside.
watch(() => session.expectedSmiles, (smiles) => { if (smiles !== text.value.trim()) text.value = smiles; });
onUnmounted(() => {
  apply();
  highlightAtoms([]);
});

/** As an image: the SVG is shown, never run. */
const drawing = computed(() => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(structureSvg.value)}`);

const compounds = (entries: readonly CatalogueEntry[]) => entries.map((entry) => entry.compound).join(' or ');
const bandsOf = (missing: MissingBand) => [...new Set(missing.bands.map(formatBand))].join(', ');

const unexplained = computed(() => {
  const ids = new Set(structureCheck.value?.unexplained ?? []);
  return rows.value.filter((row) => ids.has(row.id));
});
const allClear = computed(() => structureCheck.value && !structureCheck.value.missing.length && !unexplained.value.length);
</script>

<template>
  <div class="structure-card">
    <label for="expected-smiles">Expected compound, as SMILES
      <span class="smiles-row">
        <input id="expected-smiles" v-model="text" spellcheck="false" autocomplete="off" placeholder="e.g. CN1C=NC2=C1C(=O)N(C(=O)N2C)C"
               @input="onInput" @change="apply" @keydown.enter="apply">
        <button v-if="text" type="button" aria-label="Clear the expected compound" title="Clear" @click="clear">×</button>
      </span>
    </label>
    <p v-if="structureStatus === 'none'" class="help">Optional. Suggestions then put its groups first, and the peaks are checked against it.</p>
    <p v-else-if="structureStatus === 'loading'" class="help" role="status">Reading the structure…</p>
    <p v-else-if="structureStatus === 'invalid'" class="help error" role="alert">That isn't a structure RDKit can read. Check the SMILES.</p>
    <p v-else-if="structureStatus === 'failed'" class="help error" role="alert">
      The structure reader couldn't load. <button class="link" @click="retryStructure">Try again</button>
    </p>

    <div v-if="structureSvg" class="structure-drawing">
      <img :src="drawing" width="320" height="200" alt="Drawing of the expected compound">
    </div>

    <div v-if="structureCheck" class="structure-check">
      <p v-if="!rows.length" class="help">Pick peaks to check them against the structure.</p>
      <p v-else-if="allClear" class="callout success">Every peak above {{ STRUCTURE_CHECK.above }} cm⁻¹ fits the structure, and none of its strong bands there is missing.</p>
      <template v-else>
        <template v-if="structureCheck.missing.length">
          <h3>Expected but not found</h3>
          <ul class="check-list">
            <li v-for="(missing, i) in structureCheck.missing" :key="i" tabindex="0"
                @mouseenter="highlightAtoms(missing.atoms)" @mouseleave="highlightAtoms([])"
                @focus="highlightAtoms(missing.atoms)" @blur="highlightAtoms([])">
              {{ assignmentGroup(missing.entries[0]) }}, {{ compounds(missing.entries) }}
              <span class="bands">{{ bandsOf(missing) }} cm⁻¹</span>
            </li>
          </ul>
        </template>
        <template v-if="unexplained.length">
          <h3>Not explained by the structure</h3>
          <ul class="check-list">
            <li v-for="row in unexplained" :key="row.id">
              <button class="link" title="Select this peak" @click="select([row.id])">{{ formatX(row.x) }} {{ xUnit.label }}</button>
            </li>
          </ul>
        </template>
        <p class="help">Hints for strong bands above {{ STRUCTURE_CHECK.above }} cm⁻¹ only; hover one to see its group.</p>
      </template>
    </div>
  </div>
</template>
