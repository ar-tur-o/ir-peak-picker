// Checking the peaks against an expected structure: which groups it should show, which of
// their strong bands no peak accounts for, and which peaks no group accounts for. Hints, not
// verdicts: see STRUCTURE_CHECK for where they apply.
//
// The groups come from matching the catalogue's SMARTS patterns (media/chemistry.ts): for
// each entry, every match as atom indices, the vibrating bond's atoms first.

import { STRUCTURE_CHECK } from '../config/structure';
import { bandContains, withAncestors, type Assignment, type Band, type CatalogueEntry } from './assignments';

export interface PeakAt { id: number; wavenumber: number }

export interface MissingBand {
  /** The entries that could explain it: one, or alternatives for the same bond (an acid's monomer and dimer bands). */
  entries: CatalogueEntry[];
  /** Their own sources' bands. */
  bands: Band[];
  /** The atoms of the group in the structure, to highlight. */
  atoms: number[];
}

export interface StructureCheck {
  /** Entries whose group the structure contains, and the general entries above them. */
  expected: Set<string>;
  /** Atoms of each expected entry's group in the structure, to highlight. */
  atoms: Map<string, number[]>;
  /** Strong bands above the threshold the structure predicts, with no peak in them. */
  missing: MissingBand[];
  /** Peaks above the threshold that no expected group (and no artifact such as CO₂) accounts for. */
  unexplained: number[];
}

const ownBands = ({ citations }: Assignment): Band[] =>
  citations.filter((citation) => !citation.general).flatMap((citation) => citation.rows.flatMap((row) => row.bands));

/** Does a source call one of the entry's bands above the threshold at least strong? */
function isDiagnostic({ citations }: Assignment): boolean {
  return citations.some((citation) => !citation.general && citation.rows.some((row) =>
    (row.intensity === 's' || row.intensity === 'm-s') && row.bands.some((band) => band.low >= STRUCTURE_CHECK.above)));
}

export function checkStructure(catalogue: readonly Assignment[], groups: ReadonlyMap<string, number[][]>, peaks: readonly PeakAt[]): StructureCheck {
  const byId = new Map(catalogue.map((assignment) => [assignment.entry.id, assignment]));
  const entries = new Map(catalogue.map(({ entry }) => [entry.id, entry]));

  const expected = new Set<string>();
  const atoms = new Map<string, number[]>();
  for (const [id, matches] of groups) {
    const entry = entries.get(id);
    if (!entry) continue;
    const matched = [...new Set(matches.flat())];
    for (const each of withAncestors(entry, entries)) {
      expected.add(each.id);
      atoms.set(each.id, [...new Set([...(atoms.get(each.id) ?? []), ...matched])]);
    }
  }

  const peakIn = (bands: readonly Band[]) => peaks.some((peak) => bands.some((band) => bandContains(band, peak.wavenumber)));

  // The most specific entries only: a general one ("carbonyl compound") is covered by its narrower ones.
  const hasExpectedChild = new Set([...groups.keys()].flatMap((id) => entries.get(id)?.parent ?? []).filter((id) => groups.has(id)));
  // Entries matched on the same bond of the structure (same bond, vibration and first atom) are
  // alternatives the structure can't tell apart: one peak in any of their bands accounts for all.
  interface Alternatives { entries: Assignment[]; atoms: Set<number> }
  const alternatives = new Map<string, Alternatives>();
  for (const [id, matches] of groups) {
    const assignment = byId.get(id);
    if (!assignment || hasExpectedChild.has(id) || assignment.entry.artifact) continue;
    for (const match of matches) {
      const key: string = `${assignment.entry.bond}|${assignment.entry.vibration}|${match[0]}`;
      const group: Alternatives = alternatives.get(key) ?? { entries: [], atoms: new Set<number>() };
      if (!group.entries.includes(assignment)) group.entries.push(assignment);
      match.forEach((atom) => group.atoms.add(atom));
      alternatives.set(key, group);
    }
  }
  const missing: MissingBand[] = [];
  for (const group of alternatives.values()) {
    const bands = group.entries.flatMap(ownBands);
    if (!group.entries.some(isDiagnostic) || peakIn(bands)) continue;
    // The same entries on another bond (two ester groups) make one hint, not two.
    const same = missing.find((m) => m.entries.length === group.entries.length && group.entries.every((a) => m.entries.includes(a.entry)));
    if (same) same.atoms = [...new Set([...same.atoms, ...group.atoms])];
    else missing.push({ entries: group.entries.map((a) => a.entry), bands, atoms: [...group.atoms] });
  }

  const explaining = catalogue.filter(({ entry }) => expected.has(entry.id) || entry.artifact).map(ownBands);
  const unexplained = peaks
    .filter((peak) => peak.wavenumber >= STRUCTURE_CHECK.above)
    .filter((peak) => !explaining.some((bands) => bands.some((band) => bandContains(band, peak.wavenumber))))
    .map((peak) => peak.id);

  return { expected, atoms, missing, unexplained };
}
