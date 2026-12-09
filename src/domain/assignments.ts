// Suggested assignments for a peak, looked up by wavenumber.
//
// LICENSE: this file (and only this file) is licensed CC BY-NC-SA 4.0, not MIT,
// because its table is adapted from:
//
//   "Infrared Spectroscopy Absorption Table", LibreTexts Chemistry.
//   https://chem.libretexts.org/Ancillary_Materials/Reference/Reference_Tables/Spectroscopic_Reference_Tables/Infrared_Spectroscopy_Absorption_Table
//   Licensed CC BY-NC-SA 4.0: https://creativecommons.org/licenses/by-nc-sa/4.0/
//
// Changes from the original: the table is stored as data, with each absorption
// split into bands of numbers ("880 ± 20" becomes 860–900; a band shown in brackets
// is marked optional); triple bonds are written with ≡ (the page uses Ξ); the
// matching and ranking code below is new. You may not use this file commercially,
// and adaptations of it must be shared under the same license.

export const SOURCE = {
  title: 'Infrared Spectroscopy Absorption Table',
  publisher: 'LibreTexts',
  url: 'https://chem.libretexts.org/Ancillary_Materials/Reference/Reference_Tables/Spectroscopic_Reference_Tables/Infrared_Spectroscopy_Absorption_Table',
  license: 'CC BY-NC-SA 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
};


import type { IntensityId, WidthId } from './types';

/** A band in cm⁻¹: [low, high], with a third value of true when the source puts it in brackets. */
export type Band = readonly [number, number] | readonly [number, number, true];

export interface AssignmentEntry {
  id: string;
  bands: readonly Band[];
  intensity?: 'strong' | 'medium' | 'weak';
  shape?: 'sharp' | 'broad';
  group: string;
  vibration: string;
  compound: string;
  comment?: string;
}

/** What is known about the peak being assigned. */
export interface PeakDescriptors { intensity?: IntensityId | null; width?: WidthId | '' | null }

export interface Suggestion {
  entry: AssignmentEntry;
  /** The index of the band the peak falls in; -1 for an assignment the peak was moved away from. */
  band: number;
  /** How many of the peak's own descriptors disagree with the entry. */
  mismatches: number;
  /** The peak is no longer in any of the entry's bands. */
  outside?: boolean;
}

// One entry per row of the source table. Bands are [low, high] in cm⁻¹ (a single
// value is [v, v]); a third value of true marks a band the source puts in brackets.
// intensity: strong / medium / weak; shape: sharp / broad (left out where the source
// gives none).
export const ASSIGNMENTS: readonly AssignmentEntry[] = [
  { id: "o-h-stretching-alcohol-free", bands: [[3584, 3700]], intensity: "medium", shape: "sharp", group: "O-H", vibration: "stretching", compound: "alcohol", comment: "free" },
  { id: "o-h-stretching-alcohol-intermolecular-bonded", bands: [[3200, 3550]], intensity: "strong", shape: "broad", group: "O-H", vibration: "stretching", compound: "alcohol", comment: "intermolecular bonded" },
  { id: "n-h-stretching-primary-amine", bands: [[3400, 3500]], intensity: "medium", group: "N-H", vibration: "stretching", compound: "primary amine" },
  { id: "n-h-stretching-aliphatic-primary-amine", bands: [[3300, 3400], [3250, 3330]], intensity: "medium", group: "N-H", vibration: "stretching", compound: "aliphatic primary amine" },
  { id: "n-h-stretching-secondary-amine", bands: [[3310, 3350]], intensity: "medium", group: "N-H", vibration: "stretching", compound: "secondary amine" },
  { id: "o-h-stretching-carboxylic-acid-usually-centered-on-3000-cm", bands: [[2500, 3300]], intensity: "strong", shape: "broad", group: "O-H", vibration: "stretching", compound: "carboxylic acid", comment: "usually centered on 3000 cm⁻¹" },
  { id: "o-h-stretching-alcohol-intramolecular-bonded", bands: [[2700, 3200]], intensity: "weak", shape: "broad", group: "O-H", vibration: "stretching", compound: "alcohol", comment: "intramolecular bonded" },
  { id: "n-h-stretching-amine-salt", bands: [[2800, 3000]], intensity: "strong", shape: "broad", group: "N-H", vibration: "stretching", compound: "amine salt" },
  { id: "c-h-stretching-alkyne", bands: [[3267, 3333]], intensity: "strong", shape: "sharp", group: "C-H", vibration: "stretching", compound: "alkyne" },
  { id: "c-h-stretching-alkene", bands: [[3000, 3100]], intensity: "medium", group: "C-H", vibration: "stretching", compound: "alkene" },
  { id: "c-h-stretching-alkane", bands: [[2840, 3000]], intensity: "medium", group: "C-H", vibration: "stretching", compound: "alkane" },
  { id: "c-h-stretching-aldehyde-doublet", bands: [[2695, 2830]], intensity: "medium", group: "C-H", vibration: "stretching", compound: "aldehyde", comment: "doublet" },
  { id: "s-h-stretching-thiol", bands: [[2550, 2600]], intensity: "weak", group: "S-H", vibration: "stretching", compound: "thiol" },
  { id: "o=c=o-stretching-carbon-dioxide", bands: [[2349, 2349]], intensity: "strong", group: "O=C=O", vibration: "stretching", compound: "carbon dioxide" },
  { id: "n=c=o-stretching-isocyanate", bands: [[2250, 2275]], intensity: "strong", shape: "broad", group: "N=C=O", vibration: "stretching", compound: "isocyanate" },
  { id: "c≡n-stretching-nitrile", bands: [[2222, 2260]], intensity: "weak", group: "C≡N", vibration: "stretching", compound: "nitrile" },
  { id: "c≡c-stretching-alkyne-disubstituted", bands: [[2190, 2260]], intensity: "weak", group: "C≡C", vibration: "stretching", compound: "alkyne", comment: "disubstituted" },
  { id: "s-c≡n-stretching-thiocyanate", bands: [[2140, 2175]], intensity: "strong", group: "S-C≡N", vibration: "stretching", compound: "thiocyanate" },
  { id: "n=n=n-stretching-azide", bands: [[2120, 2160]], intensity: "strong", group: "N=N=N", vibration: "stretching", compound: "azide" },
  { id: "c=c=o-stretching-ketene", bands: [[2150, 2150]], group: "C=C=O", vibration: "stretching", compound: "ketene" },
  { id: "n=c=n-stretching-carbodiimide", bands: [[2120, 2145]], intensity: "strong", group: "N=C=N", vibration: "stretching", compound: "carbodiimide" },
  { id: "c≡c-stretching-alkyne-monosubstituted", bands: [[2100, 2140]], intensity: "weak", group: "C≡C", vibration: "stretching", compound: "alkyne", comment: "monosubstituted" },
  { id: "n=c=s-stretching-isothiocyanate", bands: [[1990, 2140]], intensity: "strong", group: "N=C=S", vibration: "stretching", compound: "isothiocyanate" },
  { id: "c=c=c-stretching-allene", bands: [[1900, 2000]], intensity: "medium", group: "C=C=C", vibration: "stretching", compound: "allene" },
  { id: "c=c=n-stretching-ketenimine", bands: [[2000, 2000]], group: "C=C=N", vibration: "stretching", compound: "ketenimine" },
  { id: "c-h-bending-aromatic-compound-overtone", bands: [[1650, 2000]], intensity: "weak", group: "C-H", vibration: "bending", compound: "aromatic compound", comment: "overtone" },
  { id: "c=o-stretching-anhydride", bands: [[1818, 1818], [1750, 1750]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "anhydride" },
  { id: "c=o-stretching-acid-halide", bands: [[1785, 1815]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "acid halide" },
  { id: "c=o-stretching-conjugated-acid-halide", bands: [[1770, 1800]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "conjugated acid halide" },
  { id: "c=o-stretching-conjugated-anhydride", bands: [[1775, 1775], [1720, 1720]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "conjugated anhydride" },
  { id: "c=o-stretching-vinyl-phenyl-ester", bands: [[1770, 1780]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "vinyl / phenyl ester" },
  { id: "c=o-stretching-carboxylic-acid-monomer", bands: [[1760, 1760]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "carboxylic acid", comment: "monomer" },
  { id: "c=o-stretching-esters-6-membered-lactone", bands: [[1735, 1750]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "esters", comment: "6-membered lactone" },
  { id: "c=o-stretching-δ-lactone-γ-1770", bands: [[1735, 1750]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "δ-lactone", comment: "γ: 1770" },
  { id: "c=o-stretching-cyclopentanone", bands: [[1745, 1745]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "cyclopentanone" },
  { id: "c=o-stretching-aldehyde", bands: [[1720, 1740]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "aldehyde" },
  { id: "c=o-stretching-α-β-unsaturated-ester-or-formates", bands: [[1715, 1730]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "α,β-unsaturated ester", comment: "or formates" },
  { id: "c=o-stretching-aliphatic-ketone-or-cyclohexanone-or-cyclopentenone", bands: [[1705, 1725]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "aliphatic ketone", comment: "or cyclohexanone or cyclopentenone" },
  { id: "c=o-stretching-carboxylic-acid-dimer", bands: [[1706, 1720]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "carboxylic acid", comment: "dimer" },
  { id: "c=o-stretching-conjugated-acid-dimer", bands: [[1680, 1710]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "conjugated acid", comment: "dimer" },
  { id: "c=o-stretching-conjugated-aldehyde", bands: [[1685, 1710]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "conjugated aldehyde" },
  { id: "c=o-stretching-primary-amide-free-associated-1650", bands: [[1690, 1690]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "primary amide", comment: "free (associated: 1650)" },
  { id: "c=n-stretching-imine-oxime", bands: [[1640, 1690]], intensity: "medium", group: "C=N", vibration: "stretching", compound: "imine / oxime" },
  { id: "c=o-stretching-conjugated-ketone", bands: [[1666, 1685]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "conjugated ketone" },
  { id: "c=o-stretching-secondary-amide-free-associated-1640", bands: [[1680, 1680]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "secondary amide", comment: "free (associated: 1640)" },
  { id: "c=o-stretching-tertiary-amide-free-associated-1630", bands: [[1680, 1680]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "tertiary amide", comment: "free (associated: 1630)" },
  { id: "c=o-stretching-δ-lactam-γ-1750-1700-β-1760-1730", bands: [[1650, 1650]], intensity: "strong", group: "C=O", vibration: "stretching", compound: "δ-lactam", comment: "γ: 1750-1700 β: 1760-1730" },
  { id: "c=c-stretching-alkene-disubstituted-trans", bands: [[1668, 1678]], intensity: "weak", group: "C=C", vibration: "stretching", compound: "alkene", comment: "disubstituted (trans)" },
  { id: "c=c-stretching-alkene-trisubstituted", bands: [[1665, 1675]], intensity: "weak", group: "C=C", vibration: "stretching", compound: "alkene", comment: "trisubstituted" },
  { id: "c=c-stretching-alkene-tetrasubstituted", bands: [[1665, 1675]], intensity: "weak", group: "C=C", vibration: "stretching", compound: "alkene", comment: "tetrasubstituted" },
  { id: "c=c-stretching-alkene-disubstituted-cis", bands: [[1626, 1662]], intensity: "medium", group: "C=C", vibration: "stretching", compound: "alkene", comment: "disubstituted (cis)" },
  { id: "c=c-stretching-alkene-vinylidene", bands: [[1648, 1658]], intensity: "medium", group: "C=C", vibration: "stretching", compound: "alkene", comment: "vinylidene" },
  { id: "c=c-stretching-conjugated-alkene", bands: [[1600, 1650]], intensity: "medium", group: "C=C", vibration: "stretching", compound: "conjugated alkene" },
  { id: "n-h-bending-amine", bands: [[1580, 1650]], intensity: "medium", group: "N-H", vibration: "bending", compound: "amine" },
  { id: "c=c-stretching-cyclic-alkene", bands: [[1566, 1650]], intensity: "medium", group: "C=C", vibration: "stretching", compound: "cyclic alkene" },
  { id: "c=c-stretching-alkene-monosubstituted", bands: [[1638, 1648]], intensity: "strong", group: "C=C", vibration: "stretching", compound: "alkene", comment: "monosubstituted" },
  { id: "c=c-stretching-α-β-unsaturated-ketone", bands: [[1610, 1620]], intensity: "strong", group: "C=C", vibration: "stretching", compound: "α,β-unsaturated ketone" },
  { id: "n-o-stretching-nitro-compound", bands: [[1500, 1550], [1290, 1372]], intensity: "strong", group: "N-O", vibration: "stretching", compound: "nitro compound" },
  { id: "c-h-bending-alkane-methylene-group", bands: [[1465, 1465]], intensity: "medium", group: "C-H", vibration: "bending", compound: "alkane", comment: "methylene group" },
  { id: "c-h-bending-alkane-methyl-group", bands: [[1450, 1450], [1375, 1375]], intensity: "medium", group: "C-H", vibration: "bending", compound: "alkane", comment: "methyl group" },
  { id: "c-h-bending-aldehyde", bands: [[1380, 1390]], intensity: "medium", group: "C-H", vibration: "bending", compound: "aldehyde" },
  { id: "c-h-bending-alkane-gem-dimethyl", bands: [[1380, 1385], [1365, 1370]], intensity: "medium", group: "C-H", vibration: "bending", compound: "alkane", comment: "gem dimethyl" },
  { id: "o-h-bending-carboxylic-acid", bands: [[1395, 1440]], intensity: "medium", group: "O-H", vibration: "bending", compound: "carboxylic acid" },
  { id: "o-h-bending-alcohol", bands: [[1330, 1420]], intensity: "medium", group: "O-H", vibration: "bending", compound: "alcohol" },
  { id: "s=o-stretching-sulfate", bands: [[1380, 1415], [1185, 1200]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfate" },
  { id: "s=o-stretching-sulfonyl-chloride", bands: [[1380, 1410], [1177, 1204]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfonyl chloride" },
  { id: "c-f-stretching-fluoro-compound", bands: [[1000, 1400]], intensity: "strong", group: "C-F", vibration: "stretching", compound: "fluoro compound" },
  { id: "o-h-bending-phenol", bands: [[1310, 1390]], intensity: "medium", group: "O-H", vibration: "bending", compound: "phenol" },
  { id: "s=o-stretching-sulfonate", bands: [[1335, 1372], [1168, 1195]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfonate" },
  { id: "s=o-stretching-sulfonamide", bands: [[1335, 1370], [1155, 1170]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfonamide" },
  { id: "s=o-stretching-sulfonic-acid-anhydrous-hydrate-1230-1120", bands: [[1342, 1350], [1150, 1165]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfonic acid", comment: "anhydrous hydrate: 1230-1120" },
  { id: "s=o-stretching-sulfone", bands: [[1300, 1350], [1120, 1160]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfone" },
  { id: "c-n-stretching-aromatic-amine", bands: [[1266, 1342]], intensity: "strong", group: "C-N", vibration: "stretching", compound: "aromatic amine" },
  { id: "c-o-stretching-aromatic-ester", bands: [[1250, 1310]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "aromatic ester" },
  { id: "c-o-stretching-alkyl-aryl-ether", bands: [[1200, 1275], [1020, 1075]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "alkyl aryl ether" },
  { id: "c-n-stretching-amine", bands: [[1020, 1250]], intensity: "medium", group: "C-N", vibration: "stretching", compound: "amine" },
  { id: "c-o-stretching-vinyl-ether", bands: [[1200, 1225], [1020, 1075]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "vinyl ether" },
  { id: "c-o-stretching-ester", bands: [[1163, 1210]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "ester" },
  { id: "c-o-stretching-tertiary-alcohol", bands: [[1124, 1205]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "tertiary alcohol" },
  { id: "c-o-stretching-aliphatic-ether", bands: [[1085, 1150]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "aliphatic ether" },
  { id: "c-o-stretching-secondary-alcohol", bands: [[1087, 1124]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "secondary alcohol" },
  { id: "c-o-stretching-primary-alcohol", bands: [[1050, 1085]], intensity: "strong", group: "C-O", vibration: "stretching", compound: "primary alcohol" },
  { id: "s=o-stretching-sulfoxide", bands: [[1030, 1070]], intensity: "strong", group: "S=O", vibration: "stretching", compound: "sulfoxide" },
  { id: "co-o-co-stretching-anhydride", bands: [[1040, 1050]], intensity: "strong", shape: "broad", group: "CO-O-CO", vibration: "stretching", compound: "anhydride" },
  { id: "c=c-bending-alkene-monosubstituted", bands: [[985, 995], [905, 915]], intensity: "strong", group: "C=C", vibration: "bending", compound: "alkene", comment: "monosubstituted" },
  { id: "c=c-bending-alkene-disubstituted-trans", bands: [[960, 980]], intensity: "strong", group: "C=C", vibration: "bending", compound: "alkene", comment: "disubstituted (trans)" },
  { id: "c=c-bending-alkene-vinylidene", bands: [[885, 895]], intensity: "strong", group: "C=C", vibration: "bending", compound: "alkene", comment: "vinylidene" },
  { id: "c-cl-stretching-halo-compound", bands: [[550, 850]], intensity: "strong", group: "C-Cl", vibration: "stretching", compound: "halo compound" },
  { id: "c=c-bending-alkene-trisubstituted", bands: [[790, 840]], intensity: "medium", group: "C=C", vibration: "bending", compound: "alkene", comment: "trisubstituted" },
  { id: "c=c-bending-alkene-disubstituted-cis", bands: [[665, 730]], intensity: "strong", group: "C=C", vibration: "bending", compound: "alkene", comment: "disubstituted (cis)" },
  { id: "c-br-stretching-halo-compound", bands: [[515, 690]], intensity: "strong", group: "C-Br", vibration: "stretching", compound: "halo compound" },
  { id: "c-i-stretching-halo-compound", bands: [[500, 600]], intensity: "strong", group: "C-I", vibration: "stretching", compound: "halo compound" },
  { id: "c-h-bending-1-2-4-trisubstituted", bands: [[860, 900], [790, 830]], intensity: "strong", group: "C-H", vibration: "bending", compound: "1,2,4-trisubstituted" },
  { id: "c-h-bending-1-3-disubstituted", bands: [[860, 900], [760, 800], [680, 720, true]], intensity: "strong", group: "C-H", vibration: "bending", compound: "1,3-disubstituted" },
  { id: "c-h-bending-1-4-disubstituted-or-1-2-3-4-tetrasubstituted", bands: [[790, 830]], intensity: "strong", group: "C-H", vibration: "bending", compound: "1,4-disubstituted or 1,2,3,4-tetrasubstituted" },
  { id: "c-h-bending-1-2-3-trisubstituted", bands: [[760, 800], [680, 720, true]], intensity: "strong", group: "C-H", vibration: "bending", compound: "1,2,3-trisubstituted" },
  { id: "c-h-bending-1-2-disubstituted", bands: [[735, 775]], intensity: "strong", group: "C-H", vibration: "bending", compound: "1,2-disubstituted" },
  { id: "c-h-bending-monosubstituted-benzene-derivative", bands: [[730, 770], [680, 720]], intensity: "strong", group: "C-H", vibration: "bending", compound: "monosubstituted benzene derivative" },
];

export const assignmentById = (id: string): AssignmentEntry | null => ASSIGNMENTS.find((entry) => entry.id === id) ?? null;

/** The group and vibration, short: "C=O stretch". */
export function assignmentGroup(entry: AssignmentEntry): string {
  const vibration = ({ stretching: 'stretch', bending: 'bend' } as Record<string, string>)[entry.vibration] ?? entry.vibration;
  return `${entry.group} ${vibration}`;
}

/** A short label for exports, e.g. "C=O stretch, aliphatic ketone". */
export const assignmentLabel = (entry: AssignmentEntry): string => `${assignmentGroup(entry)}, ${entry.compound}`;

// Peaks read off a scan are a little off, so bands are widened by this much (cm⁻¹)
// when matching; single values a little more.
const RANGE_MARGIN = 10;
const SINGLE_VALUE_MARGIN = 15;

/** A band written the usual IR way, high to low: "1725–1705", "1690", or "(720–680)" if optional. */
export function formatBand([low, high, optional]: Band): string {
  const text = low === high ? `${low}` : `${high}–${low}`;
  return optional ? `(${text})` : text;
}

function bandContains([low, high]: Band, wavenumber: number): boolean {
  const margin = low === high ? SINGLE_VALUE_MARGIN : RANGE_MARGIN;
  return wavenumber >= low - margin && wavenumber <= high + margin;
}

/** How many of the peak's own descriptors disagree with the entry. */
function mismatches(entry: AssignmentEntry, peak: PeakDescriptors): number {
  let count = 0;
  const intensity = entry.intensity ? ({ strong: 's', medium: 'm', weak: 'w' } as const)[entry.intensity] : undefined;
  if (intensity && peak.intensity && peak.intensity !== intensity) count += 1;
  if (entry.shape === 'broad' && peak.width && peak.width !== 'broad') count += 1;
  if (entry.shape === 'sharp' && peak.width === 'broad') count += 1;
  return count;
}

/** Does any of the entry's bands contain the wavenumber? Returns that band's index, or -1. */
export const matchingBand = (entry: AssignmentEntry, wavenumber: number): number => entry.bands.findIndex((band) => bandContains(band, wavenumber));

/**
 * Entries with a band at this wavenumber, best first: those whose intensity and
 * shape agree with the peak's descriptors, then those whose band the peak is inside
 * (not just within the margin), then those with a narrower band.
 *
 * `wavenumber` is in cm⁻¹; `peak` has its intensity (s/m/w) and width (broad/medium/sharp), if known.
 */
export function suggestAssignments(wavenumber: number, peak: PeakDescriptors = {}): Suggestion[] {
  const results: Suggestion[] = [];
  for (const entry of ASSIGNMENTS) {
    const band = matchingBand(entry, wavenumber);
    if (band >= 0) results.push({ entry, band, mismatches: mismatches(entry, peak) });
  }
  const width = ({ entry, band }: Suggestion) => entry.bands[band][1] - entry.bands[band][0];
  // How far outside the band itself (within the margin) the peak is.
  const outside = ({ entry, band }: Suggestion) => Math.max(0, entry.bands[band][0] - wavenumber, wavenumber - entry.bands[band][1]);
  return results.sort((a, b) => a.mismatches - b.mismatches || outside(a) - outside(b) || width(a) - width(b));
}
