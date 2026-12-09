<script setup lang="ts">
// Markup: add text, pictures and structures; reorder them as layers; edit the selected one.
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { MARKUP_COLORS, markupName } from '../../domain/markup';
import type { MarkupItem } from '../../domain/types';
import { session } from '../../state/session';
import { isSelected, ui } from '../../state/ui';
import { useListSelection } from '../composables/list-selection';
import { addPicture, addStructure, addText, reorderLayer, resetCrop, toggleCrop, updateStructure } from '../composables/markup';
import { markupFieldRequest } from '../workspace';
import NextStep from './NextStep.vue';

const fileInput = ref<HTMLInputElement | null>(null);
const mainField = ref<HTMLInputElement | HTMLTextAreaElement | null>(null);
const smilesInput = ref('');
const smilesError = ref('');
const editSmilesError = ref('');

/** The layers list shows the top layer first. */
const layers = computed(() => [...session.markup].reverse());
const clickRow = useListSelection(() => layers.value.map((item) => item.id));

/** The one selected item, for the settings below the list. */
const selected = computed<MarkupItem | null>(() => (ui.selection.length === 1
  ? session.markup.find((item) => item.id === ui.selection[0]) ?? null : null));

function onFileChosen(event: Event) {
  const input = event.target as HTMLInputElement;
  addPicture(input.files?.[0]);
  input.value = '';
}

async function onAddStructure() {
  try {
    await addStructure(smilesInput.value);
    smilesInput.value = '';
    smilesError.value = '';
  } catch (error) {
    smilesError.value = (error as Error).message;
  }
}

async function onEditSmiles(event: Event) {
  const item = selected.value;
  if (item?.kind !== 'structure') return;
  try {
    await updateStructure(item, (event.target as HTMLInputElement).value);
    editSmilesError.value = '';
  } catch (error) {
    editSmilesError.value = (error as Error).message;
  }
}

// Double-clicking an item (or adding text) puts the cursor in its main field.
watch(markupFieldRequest, async () => {
  editSmilesError.value = '';
  await nextTick();
  mainField.value?.focus();
  mainField.value?.select();
});

// Layers: rows are dragged to reorder.
const drag = reactive({ id: null as number | null, over: null as number | null, after: false });

function onDragStart(item: MarkupItem, event: DragEvent) {
  drag.id = item.id;
  event.dataTransfer!.effectAllowed = 'move';
  event.dataTransfer!.setData('text/plain', markupName(item)); // Firefox only starts a drag with data
}

function onDragOver(item: MarkupItem, event: DragEvent) {
  if (drag.id === null) return;
  event.preventDefault();
  event.dataTransfer!.dropEffect = 'move';
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  drag.over = item.id;
  drag.after = event.clientY > box.top + box.height / 2;
}

function onDrop() {
  const { id, over, after } = drag;
  onDragEnd();
  if (id !== null && over !== null) reorderLayer(id, over, after);
}

function onDragEnd() {
  Object.assign(drag, { id: null, over: null, after: false });
}

const KIND_ICONS = { text: 'T', image: '▣', structure: '⌬' } as const;
const dropClass = (item: MarkupItem) => ({
  'drop-before': drag.over === item.id && drag.id !== item.id && !drag.after,
  'drop-after': drag.over === item.id && drag.id !== item.id && drag.after,
});
</script>

<template>
  <section class="panel">
    <div class="panel-head">
      <h2>Markup <span class="count">{{ session.markup.length }}</span></h2>
    </div>
    <p>Add text, pictures and chemical structures to the plot. They're included when you export it as an image.</p>
    <div class="markup-add">
      <button @click="addText">Add text</button>
      <button @click="fileInput?.click()">Add image…</button>
      <input ref="fileInput" type="file" accept="image/*" hidden @change="onFileChosen">
    </div>
    <form class="smiles-form" @submit.prevent="onAddStructure">
      <label for="smiles-new">Add a structure from SMILES
        <span class="smiles-row">
          <input id="smiles-new" v-model="smilesInput" spellcheck="false" autocomplete="off" placeholder="e.g. CN1C=NC2=C1C(=O)N(C(=O)N2C)C">
          <button type="submit" :disabled="!smilesInput.trim()">Add</button>
        </span>
      </label>
      <p v-if="smilesError" class="help error" role="alert">{{ smilesError }}</p>
      <p class="help">SMILES is a one-line text form of a structure. Copy it from PubChem or ChemDraw, or paste a picture of the structure instead.</p>
    </form>

    <ul v-if="layers.length" class="markup-list" @dragleave.self="drag.over = null">
      <li v-for="item in layers" :key="item.id" draggable="true"
          :class="{ selected: isSelected(item.id), dragging: drag.id === item.id, ...dropClass(item) }"
          @click="clickRow(item.id, $event)" @dragstart="onDragStart(item, $event)" @dragover="onDragOver(item, $event)"
          @drop.prevent="onDrop" @dragend="onDragEnd">
        <span class="kind">{{ KIND_ICONS[item.kind] }}</span>
        <span class="name">{{ markupName(item) }}</span>
        <span class="grip" aria-hidden="true">⠿</span>
      </li>
    </ul>
    <p v-else class="empty-state">No markup yet. Double-click the plot to add text.</p>
    <p v-if="layers.length > 1" class="help">Top layer first. Drag a row to reorder; Ctrl+click or Shift+click a row to select more.</p>

    <div v-if="selected" class="editor">
      <div class="editor-head">
        <b>Selected {{ selected.kind }}</b>
      </div>
      <template v-if="selected.kind === 'text'">
        <label for="markup-text">Text
          <textarea id="markup-text" ref="mainField" v-model="selected.text" rows="2"></textarea>
        </label>
        <div class="pair">
          <label for="markup-size">Size: {{ Math.round(selected.size * 1000) / 10 }}% of plot height
            <input id="markup-size" v-model.number="selected.size" type="range" min="0.015" max="0.15" step="0.005">
          </label>
          <div>
            <span class="label-text">Color</span>
            <div class="swatches" role="radiogroup" aria-label="Color">
              <button v-for="color in MARKUP_COLORS" :key="color.id" class="swatch" role="radio" :title="color.label" :aria-label="color.label"
                      :aria-checked="selected.color === color.value" :style="{ background: color.value }" @click="selected.color = color.value"></button>
            </div>
          </div>
        </div>
        <p class="help">Text left empty removes itself.</p>
      </template>
      <template v-else>
        <template v-if="selected.kind === 'structure'">
          <label for="markup-smiles">SMILES
            <input id="markup-smiles" ref="mainField" :value="selected.smiles" spellcheck="false" autocomplete="off"
                   @change="onEditSmiles" @keydown.enter.prevent="onEditSmiles">
          </label>
          <p v-if="editSmilesError" class="help error" role="alert">{{ editSmilesError }}</p>
          <div class="pair background-row">
            <label for="markup-background">Background
              <input id="markup-background" v-model="selected.background" type="color">
            </label>
            <label for="markup-background-opacity">Background opacity: {{ Math.round(selected.backgroundOpacity * 100) }}%
              <input id="markup-background-opacity" v-model.number="selected.backgroundOpacity" type="range" min="0" max="1" step="0.05">
            </label>
          </div>
        </template>
        <label for="markup-opacity">Opacity: {{ Math.round((selected.opacity ?? 1) * 100) }}%
          <input id="markup-opacity" v-model.number="selected.opacity" type="range" min="0.1" max="1" step="0.05">
        </label>
        <div v-if="selected.kind === 'image'" class="crop-buttons">
          <button class="toggle" :class="{ on: ui.cropping === selected.id }" :aria-pressed="ui.cropping === selected.id"
                  @click="toggleCrop(selected.id)">{{ ui.cropping === selected.id ? 'Done cropping' : 'Crop' }}</button>
          <button v-if="selected.crop" @click="resetCrop(selected)">Reset crop</button>
        </div>
      </template>
    </div>

    <NextStep />
  </section>
</template>
