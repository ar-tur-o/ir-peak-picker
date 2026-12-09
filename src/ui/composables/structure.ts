// The expected compound: read with RDKit (loaded on first use), its groups matched against the
// catalogue, the peaks checked against them, and its drawing, with the atoms of whatever the
// pointer is over highlighted.

import { computed, effectScope, shallowRef, watch } from 'vue';
import { themeColors, watchThemeChanges } from '../../canvas/theme';
import { CATALOGUE, ENTRIES } from '../../domain/assignment-data';
import { checkStructure, type StructureCheck } from '../../domain/structure';
import { toWavenumber } from '../../domain/units';
import { createMatcher, drawStructure, parseSmiles, type GroupMatches, type Mol } from '../../media/chemistry';
import { loadRDKit } from '../../media/rdkit';
import { rows } from '../../state/derived';
import { session } from '../../state/session';
import { ui } from '../../state/ui';

export type StructureStatus = 'none' | 'loading' | 'invalid' | 'ready' | 'failed';

/** Where reading the structure is: nothing entered, loading RDKit, not valid SMILES, read, or RDKit failed to load. */
export const structureStatus = shallowRef<StructureStatus>('none');
const groups = shallowRef<GroupMatches | null>(null);
/** The structure read from the SMILES; kept for drawing until the SMILES changes. */
let mol: Mol | null = null;
const molVersion = shallowRef(0);

let matcher: ReturnType<typeof createMatcher> | null = null;
let job = 0;

async function read(smiles: string) {
  const current = ++job;
  mol?.delete();
  mol = null;
  groups.value = null;
  molVersion.value++;
  if (!smiles.trim()) { structureStatus.value = 'none'; return; }
  structureStatus.value = 'loading';
  try {
    const rdkit = await loadRDKit();
    if (current !== job) return; // the SMILES changed while RDKit loaded
    matcher ??= createMatcher(rdkit, ENTRIES);
    const parsed = parseSmiles(rdkit, smiles);
    if (!parsed) { structureStatus.value = 'invalid'; return; }
    mol = parsed;
    groups.value = matcher.match(parsed);
    molVersion.value++;
    structureStatus.value = 'ready';
  } catch {
    if (current === job) structureStatus.value = 'failed';
  }
}

/** Try loading RDKit again after it failed (offline the first time, say). */
export const retryStructure = () => read(session.expectedSmiles);

/** The check, once the structure is read; null otherwise. */
export const structureCheck = computed<StructureCheck | null>(() => {
  if (!groups.value) return null;
  const unit = session.axes.x.unit;
  return checkStructure(CATALOGUE, groups.value, rows.value.map((row) => ({ id: row.id, wavenumber: toWavenumber(row.x, unit) })));
});

/** Ids of the entries the structure contains, for ranking suggestions; null without one. */
export const expectedEntries = computed(() => structureCheck.value?.expected ?? null);

/** The atoms of an entry's group in the structure, to highlight; none if it isn't there. */
export const atomsOf = (entryId: string): readonly number[] => structureCheck.value?.atoms.get(entryId) ?? [];

const toUnit = (css: string): [number, number, number] => {
  const [r, g, b] = (css.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number);
  return [r / 255, g / 255, b / 255];
};

const scope = effectScope(true);
const theme = scope.run(() => watchThemeChanges())!;

/** The drawing as SVG markup, redrawn when the highlight or the theme changes; '' without a structure. */
export const structureSvg = computed(() => {
  void molVersion.value;
  void theme.version.value;
  if (!mol) return '';
  const colours = themeColors(document.body);
  return drawStructure(mol, {
    width: 320, height: 200, highlight: ui.highlightAtoms, ink: toUnit(colours.ink), accent: toUnit(colours.accent),
  });
});

scope.run(() => watch(() => session.expectedSmiles, read, { immediate: true }));
