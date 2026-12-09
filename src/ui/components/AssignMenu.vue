<script setup lang="ts">
// Suggested assignments for one peak (double-click it): a menu next to the peak, from the reference table.
import { computed, nextTick, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import { assignmentById, formatBand, SOURCE, suggestAssignments, type Suggestion } from '../../domain/assignments';
import { toWavenumber } from '../../domain/units';
import { formatX, rows, xUnit } from '../../state/derived';
import { commit } from '../../state/history';
import { session } from '../../state/session';
import { closeAssignments, ui } from '../../state/ui';
import { covered } from '../composables/layout';
import { clientPointOf } from '../workspace';

const props = defineProps<{ host: HTMLElement | null }>();

const menu = ref<HTMLElement | null>(null);
const position = reactive({ left: 0, top: 0 });

/** The peak, and the table rows to offer for it. */
const contents = computed(() => {
  const row = rows.value.find((r) => r.id === ui.assignFor);
  if (!row) return null;
  const items: Suggestion[] = suggestAssignments(toWavenumber(row.x, session.axes.x.unit), row);
  // An assignment the peak was moved away from stays visible, marked, so it can be cleared.
  const current = row.assignment && !items.some((item) => item.entry.id === row.assignment) ? assignmentById(row.assignment) : null;
  if (current) items.unshift({ entry: current, band: -1, mismatches: 0, outside: true });
  return { row, items };
});

/** Pick an entry for the open peak; picking its current one clears it. */
function choose(entryId: string) {
  const point = session.points.find((p) => p.id === ui.assignFor);
  if (!point) return;
  point.assignment = point.assignment === entryId ? null : entryId;
  commit('peaks');
}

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
onUnmounted(() => window.removeEventListener('pointerdown', onPointerDown, true));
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
        <thead><tr><th>cm⁻¹</th><th>Group</th><th>Compound class</th><th>Appearance</th></tr></thead>
        <tbody>
          <tr v-for="item in contents.items" :key="item.entry.id" tabindex="0" role="button"
              :class="{ chosen: contents.row.assignment === item.entry.id }" :aria-pressed="contents.row.assignment === item.entry.id"
              :title="contents.row.assignment === item.entry.id ? 'Click to remove this assignment' : 'Click to assign'"
              @click="choose(item.entry.id)" @keydown.enter.prevent="choose(item.entry.id)" @keydown.space.prevent="choose(item.entry.id)">
            <td class="num">
              <span v-for="(band, i) in item.entry.bands" :key="i" :class="{ hit: i === item.band }">{{ formatBand(band) }}</span>
              <span v-if="item.outside" class="tag">outside range</span>
            </td>
            <td>{{ item.entry.group }} <span class="muted">{{ item.entry.vibration }}</span></td>
            <td>{{ item.entry.compound }}<span v-if="item.entry.comment" class="comment">{{ item.entry.comment }}</span></td>
            <td :class="{ off: item.mismatches }" :title="item.mismatches ? 'Differs from this peak\'s intensity or width' : ''">
              {{ [item.entry.intensity, item.entry.shape].filter(Boolean).join(', ') || '–' }}
            </td>
          </tr>
        </tbody>
      </table>
      <p v-else class="assign-empty">Nothing in the table at this wavenumber.</p>
    </div>
    <p class="assign-foot">
      Typical ranges only; confirm with other bands. From the
      <a :href="SOURCE.url" target="_blank" rel="noopener">{{ SOURCE.title }}</a>
      ({{ SOURCE.publisher }}, <a :href="SOURCE.licenseUrl" target="_blank" rel="noopener">{{ SOURCE.license }}</a>).
    </p>
  </div>
</template>
