<script setup lang="ts">
// Suggested assignments for one peak (double-click it): a menu next to the peak, from the
// reference data. A peak can have several assignments; the first is its main one.
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { CATALOGUE, SOURCES } from '../../domain/assignment-data';
import {
  assignmentLabel, citationBands, evaluate, formatBand, formatIntensity, suggestAssignments, type AssignmentSuggestion, type Citation,
} from '../../domain/assignments';
import { toWavenumber } from '../../domain/units';
import { formatX, rows, xUnit } from '../../state/derived';
import { makeMainAssignment, toggleAssignment } from '../../state/items';
import { session } from '../../state/session';
import { closeAssignments, highlightAtoms, ui } from '../../state/ui';
import { covered } from '../composables/layout';
import { atomsOf, expectedEntries } from '../composables/structure';
import { clientPointOf } from '../workspace';

const props = defineProps<{ host: HTMLElement | null }>();

const menu = ref<HTMLElement | null>(null);
const position = reactive({ left: 0, top: 0 });

/** The peak, and the entries to offer for it. */
const contents = computed(() => {
  const row = rows.value.find((r) => r.id === ui.assignFor);
  if (!row) return null;
  const wavenumber = toWavenumber(row.x, session.axes.x.unit);
  const items: AssignmentSuggestion[] = suggestAssignments(CATALOGUE, wavenumber, row, expectedEntries.value);
  // Assignments the peak was moved away from stay visible, first and marked, so they can be removed.
  const away = row.assignments.filter(({ entry }) => !items.some((item) => item.entry.id === entry.id));
  items.unshift(...away.map((assignment) => evaluate(assignment, wavenumber, row, expectedEntries.value)));
  const chosen = row.assignments.map(({ entry }) => entry.id);
  return { row, items, chosen };
});

const toggle = (entryId: string) => ui.assignFor !== null && toggleAssignment(ui.assignFor, entryId);
const makeMain = (entryId: string) => ui.assignFor !== null && makeMainAssignment(ui.assignFor, entryId);

/** What one source says, for its tag's tooltip: "OpenStax, Section 19.14, Table 19.2: 1715 (s) — saturated ketone". */
function citationTitle({ source, rows: cited, general }: Citation): string {
  const lines = cited.map((row) => {
    const bands = row.bands.map(formatBand).join(', ');
    const words = [row.intensityText, row.shape].filter(Boolean).join(', ');
    return `${bands}${words ? ` (${words})` : ''}${row.note ? ` — ${row.note}` : ''}`;
  });
  const heading = `${source.short}${cited[0].location ? `, ${cited[0].location}` : ''}`;
  const about = general ? [`Only gives the general ${assignmentLabel(general)}, which this is one kind of.`] : [];
  return [heading, ...about, ...new Set(lines)].join('\n');
}

/** Whether a row is in the expected compound ('expected'), not in it ('unexpected'), or there's no compound (''). */
const expectation = (item: AssignmentSuggestion) => (item.expected === null ? '' : item.expected ? 'expected' : 'unexpected');

const supports = (item: AssignmentSuggestion, citation: Citation) => item.supporting.includes(citation);
const appearance = (item: AssignmentSuggestion) => [formatIntensity(item.intensity), item.shape].filter(Boolean).join(', ') || '–';
const envelope = (item: AssignmentSuggestion) => formatBand(item.envelope);
/** Each source's bands, when they differ from the envelope. */
const bandsTitle = (item: AssignmentSuggestion) =>
  item.citations.map((citation) => `${citation.source.short}: ${citationBands(citation).map(formatBand).join(', ')}`).join('\n');

/** Next to the peak without covering it: to its right, left, below or above, whichever fits inside the canvas area. */
function place() {
  const element = menu.value;
  if (!element || !props.host || ui.assignFor === null) return;
  const host = props.host.getBoundingClientRect();
  const area = { left: host.left, top: host.top, bottom: host.bottom - covered.value.bottom, right: host.right - covered.value.right };
  const point = clientPointOf(ui.assignFor) ?? { x: (area.left + area.right) / 2, y: (area.top + area.bottom) / 2 };
  const { offsetWidth: width, offsetHeight: height } = element;
  const gap = 16;
  const edge = 8;
  const clampX = (x: number) => Math.max(area.left + edge, Math.min(x, area.right - width - edge));
  const clampY = (y: number) => Math.max(area.top + edge, Math.min(y, area.bottom - height - edge));
  const candidates = [
    { left: point.x + gap, top: clampY(point.y - 24) },             // right
    { left: point.x - gap - width, top: clampY(point.y - 24) },     // left
    { left: clampX(point.x - width / 2), top: point.y + gap },      // below
    { left: clampX(point.x - width / 2), top: point.y - 2 * gap - height }, // above, clear of the label
  ];
  const fits = ({ left, top }: { left: number; top: number }) => left >= area.left + edge && left + width <= area.right - edge
    && top >= area.top + edge && top + height <= area.bottom - edge;
  Object.assign(position, candidates.find(fits) ?? { left: clampX(candidates[0].left), top: clampY(candidates[0].top) });
}

// A press anywhere outside the menu closes it.
function onPointerDown(event: PointerEvent) {
  if (!menu.value?.contains(event.target as Node)) closeAssignments();
}

watch(() => ui.assignFor, () => nextTick(place));
onMounted(() => {
  nextTick(place);
  window.addEventListener('pointerdown', onPointerDown, true);
});
onUnmounted(() => {
  window.removeEventListener('pointerdown', onPointerDown, true);
  highlightAtoms([]);
});
</script>

<template>
  <div v-if="contents" ref="menu" class="assign-menu glass" role="dialog" aria-label="Suggested assignments"
       :style="{ left: `${position.left}px`, top: `${position.top}px` }">
    <div class="assign-head">
      <span><b>{{ formatX(contents.row.x) }} {{ xUnit.label }}</b> <span class="muted">possible assignments</span></span>
      <button class="tool" aria-label="Close" title="Close (Esc)" @click="closeAssignments">×</button>
    </div>
    <div class="assign-scroll">
      <table v-if="contents.items.length" class="assign-table">
        <thead><tr><th>cm⁻¹</th><th>Group</th><th>Compound class</th><th>Appearance</th><th>Sources</th></tr></thead>
        <tbody>
          <tr v-for="item in contents.items" :key="item.entry.id" tabindex="0" role="button"
              :class="[expectation(item), { chosen: contents.chosen.includes(item.entry.id) }]" :aria-pressed="contents.chosen.includes(item.entry.id)"
              :title="contents.chosen.includes(item.entry.id) ? 'Click to remove this assignment' : 'Click to add this assignment'"
              @mouseenter="highlightAtoms(atomsOf(item.entry.id))" @mouseleave="highlightAtoms([])"
              @click="toggle(item.entry.id)" @keydown.enter.prevent="toggle(item.entry.id)" @keydown.space.prevent="toggle(item.entry.id)">
            <td class="num" :title="bandsTitle(item)">
              {{ envelope(item) }}
              <span v-if="!item.supporting.length" class="tag">outside range</span>
            </td>
            <td>{{ item.entry.bond }} <span class="muted">{{ item.entry.vibration }}</span></td>
            <td>
              {{ item.entry.compound }}<span v-if="item.entry.qualifier" class="comment">{{ item.entry.qualifier }}</span>
              <span v-if="item.expected" class="rank in-structure">in expected compound</span>
              <span v-if="contents.chosen[0] === item.entry.id" class="rank main">main</span>
              <button v-else-if="contents.chosen.includes(item.entry.id)" class="rank make-main" title="Make this the main assignment"
                      @click.stop="makeMain(item.entry.id)" @keydown.enter.stop @keydown.space.stop>make main</button>
            </td>
            <td :class="{ off: item.fit.intensityMismatch || item.fit.shapeMismatch }"
                :title="item.fit.intensityMismatch || item.fit.shapeMismatch ? 'No source agrees with this peak\'s intensity or width' : ''">
              {{ appearance(item) }}
            </td>
            <td class="sources">
              <span v-for="citation in item.citations" :key="citation.source.id" class="source"
                    :class="{ supports: supports(item, citation) }" :title="citationTitle(citation)">{{ citation.source.short }}<template v-if="citation.general"> (general)</template></span>
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="assign-empty">Nothing in the reference tables at this wavenumber.</p>
    </div>
    <p class="assign-foot">
      Click to add or remove; a peak can have several, the first is the main one. Typical ranges only; confirm with other bands.
      Sources in bold place the peak in their range; hover one for what it says; "general" ones only give the broader group.
      <template v-if="expectedEntries">Groups in the expected compound come first; the rest are dimmed.</template> From
      <template v-for="({ source }, i) in SOURCES" :key="source.id">{{ i ? ' and ' : '' }}<a :href="source.url" target="_blank" rel="noopener">{{ source.short }}</a>
        (<a :href="source.licenseUrl" target="_blank" rel="noopener">{{ source.license }}</a>)</template>.
    </p>
  </div>
</template>
