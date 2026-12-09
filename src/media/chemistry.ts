// Reading a structure with RDKit: parse SMILES, find which catalogue entries' groups it
// contains, and draw it with some atoms highlighted. Takes a loaded RDKit module, so it
// runs the same in the browser (media/rdkit.ts loads it) and in unit tests (Node).

import type { MainModule, Mol } from '@rdkit/rdkit';

export type RDKit = MainModule;
export type { Mol };

/** An entry's patterns, as the catalogue gives them. */
export interface PatternEntry { id: string; smarts: readonly string[] | null }

/** For each entry whose group the structure contains: every match, as atom indices, the bond's atoms first. */
export type GroupMatches = Map<string, number[][]>;

/** The structure, or null if the SMILES can't be read. The caller frees it with mol.delete(). */
export function parseSmiles(rdkit: RDKit, smiles: string): Mol | null {
  const text = smiles.trim();
  if (!text) return null;
  const mol = rdkit.get_mol(text);
  if (mol && mol.is_valid() && mol.get_num_atoms() > 0) return mol;
  mol?.delete();
  return null;
}

interface Match { atoms: number[] }
const parseMatches = (json: string): Match[] => {
  const result = JSON.parse(json) as Match[] | Record<string, never>;
  return Array.isArray(result) ? result : [];
};

// A pattern with / or \ asks for a double bond's geometry (cis or trans). Where the
// structure gives the geometry, RDKit matches it exactly; where it doesn't, both cis and
// trans count, so the plain pattern is matched against the bonds that have no geometry.
const hasGeometry = (smarts: string) => /[/\\]/.test(smarts);

/** Matches a set of entries' patterns, compiling each pattern once. Free it with dispose(). */
export function createMatcher(rdkit: RDKit, entries: readonly PatternEntry[]) {
  const queries = new Map<string, Mol>();
  const query = (smarts: string): Mol => {
    let compiled = queries.get(smarts);
    if (!compiled) {
      compiled = rdkit.get_qmol(smarts) ?? undefined;
      if (!compiled) throw new Error(`Not a valid SMARTS pattern: ${smarts}`);
      queries.set(smarts, compiled);
    }
    return compiled;
  };

  function matchPattern(mol: Mol, smarts: string, bondsWithoutGeometry: () => Set<string>): number[][] {
    if (!hasGeometry(smarts)) return parseMatches(mol.get_substruct_matches(query(smarts))).map((m) => m.atoms);
    const exact = parseMatches(mol.get_substruct_matches(query(smarts), JSON.stringify({ useChirality: true })));
    const plain = parseMatches(mol.get_substruct_matches(query(smarts.replace(/[/\\]/g, ''))));
    const unspecified = plain.filter(({ atoms: [a, b] }) => bondsWithoutGeometry().has(bondKey(a, b)));
    return [...exact, ...unspecified].map((m) => m.atoms);
  }

  return {
    /** Which entries' groups the structure contains. */
    match(mol: Mol): GroupMatches {
      let unspecified: Set<string> | null = null;
      const bondsWithoutGeometry = () => (unspecified ??= doubleBondsWithoutGeometry(mol));
      const found: GroupMatches = new Map();
      for (const { id, smarts } of entries) {
        const atoms = (smarts ?? []).flatMap((pattern) => matchPattern(mol, pattern, bondsWithoutGeometry));
        if (atoms.length) found.set(id, uniqueMatches(atoms));
      }
      return found;
    },
    dispose() {
      for (const compiled of queries.values()) compiled.delete();
      queries.clear();
    },
  };
}

const bondKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);

/** The double bonds whose geometry the structure leaves open. */
function doubleBondsWithoutGeometry(mol: Mol): Set<string> {
  const { molecules } = JSON.parse(mol.get_json()) as { molecules: { bonds: { bo?: number; atoms: [number, number]; stereo?: string }[] }[] };
  const bonds = molecules[0]?.bonds ?? [];
  return new Set(bonds.filter((bond) => bond.bo === 2 && (!bond.stereo || bond.stereo === 'unspecified' || bond.stereo === 'either'))
    .map(({ atoms: [a, b] }) => bondKey(a, b)));
}

/** The same atoms matched in another order (a symmetric group) count once. */
function uniqueMatches(matches: number[][]): number[][] {
  const seen = new Set<string>();
  return matches.filter((atoms) => {
    const key = [...atoms].sort((a, b) => a - b).join(',');
    return !seen.has(key) && !!seen.add(key);
  });
}

export interface DrawOptions {
  width: number;
  height: number;
  /** Atoms to highlight. */
  highlight: readonly number[];
  /** Colours as [r, g, b] from 0 to 1: the bonds and labels, and the highlight. */
  ink: [number, number, number];
  accent: [number, number, number];
}

/** The structure as an SVG string, on a transparent background. */
export function drawStructure(mol: Mol, { width, height, highlight, ink, accent }: DrawOptions): string {
  const atoms = [...new Set(highlight)];
  const inMatch = new Set(atoms);
  const bonds = bondsBetween(mol, inMatch);
  return mol.get_svg_with_highlights(JSON.stringify({
    width, height, atoms, bonds,
    backgroundColour: [1, 1, 1, 0],
    symbolColour: ink,
    // One colour for every element keeps it readable on the frosted sidebar in both themes.
    atomColourPalette: { 0: ink, 1: ink, 6: ink, 7: ink, 8: ink, 9: ink, 15: ink, 16: ink, 17: ink, 35: ink, 53: ink },
    highlightColour: [...accent, 0.6],
    highlightBondWidthMultiplier: 12,
    bondLineWidth: 1.5,
    clearBackground: false,
    addStereoAnnotation: false,
  }));
}

/** The bonds whose both atoms are in the set. */
function bondsBetween(mol: Mol, atoms: Set<number>): number[] {
  if (!atoms.size) return [];
  const { molecules } = JSON.parse(mol.get_json()) as { molecules: { bonds: { atoms: [number, number] }[] }[] };
  return (molecules[0]?.bonds ?? []).flatMap(({ atoms: [a, b] }, index) => (atoms.has(a) && atoms.has(b) ? [index] : []));
}
