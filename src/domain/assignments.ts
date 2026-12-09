// Suggested assignments for a peak, looked up by wavenumber in the reference data.
//
// The data (src/data/assignments, CC BY-NC-SA 4.0) is a catalogue of entries — what a
// band can be assigned to — and one file per source, whose rows give that source's
// bands for an entry. Here the rows are grouped into citations (one per source per
// entry), and a peak is matched against every source's own bands: an entry is
// suggested if any source's band contains the peak, and ranks higher the more sources
// agree. See src/data/assignments/README.md.

import type { IntensityId, WidthId } from './types';

/** An intensity as a source gives it, on one scale for every source. */
export type Intensity = 'w' | 'w-m' | 'm' | 'm-s' | 's' | 'variable';
export const INTENSITY_SCALE: readonly Intensity[] = ['w', 'w-m', 'm', 'm-s', 's', 'variable'];
export type Shape = 'sharp' | 'broad';

/** A band in cm⁻¹, low ≤ high (equal for a single value). */
export interface Band { low: number; high: number; bracketed?: boolean }

export interface CatalogueEntry {
  id: string;
  /** The bond or group, as written: "C=O", "O-H". */
  bond: string;
  vibration: string;
  compound: string;
  /** What narrows the entry down: "free", "dimer", "disubstituted (cis)". */
  qualifier: string | null;
  /** The general entry this one narrows down ("carbonyl compound" for "aliphatic ketone"), if any. */
  parent: string | null;
  /** Not from the sample: CO₂ from the air. A peak it explains is never flagged as unexpected. */
  artifact: boolean;
  /**
   * SMARTS patterns for the group: a structure containing any of them is expected to show
   * this band. Each starts with the atoms of the bond the entry names. null: the structure
   * can't tell.
   */
  smarts: string[] | null;
}

export interface SourceMeta {
  id: string;
  /** A short name for tags and columns: "OpenStax". */
  short: string;
  title: string;
  authors: string | null;
  publisher: string;
  year: number | null;
  url: string;
  license: string;
  licenseUrl: string;
  /** When the data was taken from the source (YYYY-MM-DD). */
  retrieved: string;
  /** Wording the source asks for in attributions, if any. */
  attribution: string | null;
  /** How the data differs from the source, as its licence asks. */
  changes: string;
}

export interface SourceRow {
  entry: string;
  location: string | null;
  bands: Band[];
  intensity: Intensity | null;
  intensityText: string | null;
  shape: Shape | null;
  note: string | null;
  mappingNote?: string;
}

export interface SourceFile { source: SourceMeta; rows: SourceRow[] }

/**
 * What one source says about one entry: every row it has for it. A source that gives only
 * the general class (OpenStax's "carbonyl compound") is cited for each narrower entry too,
 * with `general` naming the entry it actually describes.
 */
export interface Citation { source: SourceMeta; rows: SourceRow[]; general: CatalogueEntry | null }

/** A catalogue entry with every source that describes it, its own citations first. */
export interface Assignment { entry: CatalogueEntry; citations: Citation[] }

/** An intensity span on the w (0) … s (2) scale. */
export interface IntensitySpan { from: 'w' | 'm' | 's'; to: 'w' | 'm' | 's' }

/** What is known about the peak being assigned. */
export interface PeakDescriptors { intensity?: IntensityId | null; width?: WidthId | '' | null }

export interface AssignmentSuggestion {
  entry: CatalogueEntry;
  citations: Citation[];
  /** The citations with a band that contains the peak. */
  supporting: Citation[];
  /** Whether the expected structure contains this group; null without a structure. */
  expected: boolean | null;
  agreement: { supporting: number; total: number };
  /** The entry's own sources' bands together, lowest to highest. */
  envelope: { low: number; high: number };
  /** The span of the sources' intensities; 'variable' if one says so and none gives more. */
  intensity: IntensitySpan | 'variable' | null;
  shape: Shape | null;
  fit: {
    /** Inside at least one source's band itself, not just its margin. */
    inside: boolean;
    /** cm⁻¹ outside the nearest band; 0 when inside. */
    distance: number;
    /** No source's intensity agrees with the peak's. */
    intensityMismatch: boolean;
    /** No source's shape agrees with the peak's width. */
    shapeMismatch: boolean;
  };
}

/**
 * Group the source rows by entry, one citation per source, in catalogue order. A source that
 * doesn't describe an entry itself but describes one of its general entries (its parent, or
 * the parent's parent) is cited for it as general.
 */
export function buildCatalogue(entries: readonly CatalogueEntry[], sources: readonly SourceFile[]): Assignment[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const own = (entry: CatalogueEntry, general: CatalogueEntry | null): Citation[] => sources
    .map(({ source, rows }) => ({ source, rows: rows.filter((row) => row.entry === entry.id), general }))
    .filter((citation) => citation.rows.length > 0);
  return entries.map((entry) => {
    const citations = own(entry, null);
    for (let parent = byId.get(entry.parent ?? ''); parent; parent = byId.get(parent.parent ?? '')) {
      for (const citation of own(parent, parent)) {
        if (!citations.some((c) => c.source.id === citation.source.id)) citations.push(citation);
      }
    }
    return { entry, citations };
  });
}

/** The entry and the general entries above it, nearest first. */
export function withAncestors(entry: CatalogueEntry, byId: ReadonlyMap<string, CatalogueEntry>): CatalogueEntry[] {
  const chain = [entry];
  for (let parent = byId.get(entry.parent ?? ''); parent && !chain.includes(parent); parent = byId.get(parent.parent ?? '')) chain.push(parent);
  return chain;
}

/** The group and vibration, short: "C=O stretch". */
export function assignmentGroup(entry: CatalogueEntry): string {
  const vibration = ({ stretching: 'stretch', bending: 'bend' } as Record<string, string>)[entry.vibration] ?? entry.vibration;
  return `${entry.bond} ${vibration}`;
}

/** The compound class with its qualifier: "alcohol, free". */
export const assignmentCompound = (entry: CatalogueEntry): string =>
  (entry.qualifier ? `${entry.compound}, ${entry.qualifier}` : entry.compound);

/** A label for exports: "C=O stretch, aliphatic ketone". */
export const assignmentLabel = (entry: CatalogueEntry): string => `${assignmentGroup(entry)}, ${assignmentCompound(entry)}`;

/** A band written the usual IR way, high to low: "1725–1705", "1690", or "(720–680)" if bracketed. */
export function formatBand({ low, high, bracketed }: Band): string {
  const text = low === high ? `${low}` : `${high}–${low}`;
  return bracketed ? `(${text})` : text;
}

/** An intensity span as text: "s", "m–s". */
export function formatIntensity(span: IntensitySpan | 'variable' | null): string {
  if (!span) return '';
  if (span === 'variable') return 'variable';
  return span.from === span.to ? span.from : `${span.from}–${span.to}`;
}

/** A citation's bands, without repeats (a source can list the same value in several tables). */
export function citationBands(citation: Citation): Band[] {
  const seen = new Set<string>();
  return citation.rows.flatMap((row) => row.bands).filter((band) => {
    const key = `${band.low}-${band.high}`;
    return !seen.has(key) && !!seen.add(key);
  });
}

// Peaks read off a scan are a little off, so bands are widened by this much (cm⁻¹)
// when matching; single values a little more.
const RANGE_MARGIN = 10;
const SINGLE_VALUE_MARGIN = 15;

export const bandMargin = ({ low, high }: Band): number => (low === high ? SINGLE_VALUE_MARGIN : RANGE_MARGIN);

/** How far outside the band the wavenumber is, in cm⁻¹; 0 inside it. */
export const bandDistance = ({ low, high }: Band, wavenumber: number): number => Math.max(0, low - wavenumber, wavenumber - high);

/** Whether the band, widened by its margin, contains the wavenumber. */
export const bandContains = (band: Band, wavenumber: number): boolean => bandDistance(band, wavenumber) <= bandMargin(band);

// The w/m/s scale, as positions: w–m spans 0..1.
const SPAN: Record<Exclude<Intensity, 'variable'>, [number, number]> = { w: [0, 0], 'w-m': [0, 1], m: [1, 1], 'm-s': [1, 2], s: [2, 2] };
const LEVELS = ['w', 'm', 's'] as const;
const PEAK_LEVEL: Record<IntensityId, number> = { w: 0, m: 1, s: 2 };

function intensitySpan(rows: readonly SourceRow[]): IntensitySpan | 'variable' | null {
  const spans = rows.map((row) => row.intensity).filter((i): i is Exclude<Intensity, 'variable'> => !!i && i !== 'variable').map((i) => SPAN[i]);
  if (!spans.length) return rows.some((row) => row.intensity === 'variable') ? 'variable' : null;
  return { from: LEVELS[Math.min(...spans.map(([low]) => low))], to: LEVELS[Math.max(...spans.map(([, high]) => high))] };
}

/** One shape if the sources agree on it, otherwise none. */
function commonShape(rows: readonly SourceRow[]): Shape | null {
  const shapes = new Set(rows.map((row) => row.shape).filter((shape): shape is Shape => !!shape));
  return shapes.size === 1 ? [...shapes][0] : null;
}

/** Does any row that gives an intensity agree with the peak's? (No rows giving one: no disagreement.) */
function intensityAgrees(rows: readonly SourceRow[], peak: PeakDescriptors): boolean {
  if (!peak.intensity) return true;
  const level = PEAK_LEVEL[peak.intensity];
  const covers = (intensity: Intensity) => intensity === 'variable' || (SPAN[intensity][0] <= level && level <= SPAN[intensity][1]);
  const given = rows.map((row) => row.intensity).filter((intensity): intensity is Intensity => !!intensity);
  return !given.length || given.some(covers);
}

/** Does any row that gives a shape agree with the peak's width? A sharp band agrees with a sharp or medium peak. */
function shapeAgrees(rows: readonly SourceRow[], peak: PeakDescriptors): boolean {
  if (!peak.width) return true;
  const given = rows.filter((row) => row.shape);
  return !given.length || given.some((row) => (row.shape === 'broad' ? peak.width === 'broad' : peak.width !== 'broad'));
}

const contains = (citation: Citation, wavenumber: number) => citation.rows.some((row) => row.bands.some((band) => bandContains(band, wavenumber)));

/**
 * How an assignment fits a peak at this wavenumber, whether or not any of its bands contains it.
 * The entry's own sources decide its range, intensity, shape and fit; a general source only
 * adds its agreement, and only where the entry's own sources place the peak too.
 */
export function evaluate(
  { entry, citations }: Assignment, wavenumber: number, peak: PeakDescriptors = {}, expected: ReadonlySet<string> | null = null,
): AssignmentSuggestion {
  const own = citations.filter((citation) => !citation.general);
  const rows = own.flatMap((citation) => citation.rows);
  const bands = rows.flatMap((row) => row.bands);
  const ownSupporting = own.filter((citation) => contains(citation, wavenumber));
  const supporting = ownSupporting.length ? citations.filter((citation) => contains(citation, wavenumber)) : [];
  const distance = Math.min(...bands.map((band) => bandDistance(band, wavenumber)));
  return {
    entry,
    citations,
    supporting,
    expected: expected ? expected.has(entry.id) : null,
    agreement: { supporting: supporting.length, total: citations.length },
    envelope: { low: Math.min(...bands.map((band) => band.low)), high: Math.max(...bands.map((band) => band.high)) },
    intensity: intensitySpan(rows),
    shape: commonShape(rows),
    fit: {
      inside: distance === 0,
      distance,
      intensityMismatch: !intensityAgrees(rows, peak),
      shapeMismatch: !shapeAgrees(rows, peak),
    },
  };
}

/** The narrowest band that contains the wavenumber, for ranking a precise match above a vague one. */
function narrowestSupportingBand(suggestion: AssignmentSuggestion, wavenumber: number): number {
  const widths = suggestion.supporting.filter((citation) => !citation.general).flatMap((citation) => citation.rows.flatMap((row) => row.bands))
    .filter((band) => bandContains(band, wavenumber)).map((band) => band.high - band.low);
  return Math.min(...widths);
}

const mismatches = ({ fit }: AssignmentSuggestion) => Number(fit.intensityMismatch) + Number(fit.shapeMismatch);

/**
 * Entries with a band at this wavenumber (in any of their own sources, within the margin),
 * best first: groups the expected structure contains (when there is one), then fewer
 * disagreements with the peak's intensity and width, then more sources agreeing, then closer
 * to a band, then a narrower band. A close match to the peak counts before agreement: the
 * sources mostly agree on the numbers, so agreement only breaks ties.
 *
 * `wavenumber` is in cm⁻¹; `peak` has its intensity (s/m/w) and width (broad/medium/sharp), if
 * known; `expected` holds the ids of the entries the expected structure contains.
 */
export function suggestAssignments(
  catalogue: readonly Assignment[], wavenumber: number, peak: PeakDescriptors = {}, expected: ReadonlySet<string> | null = null,
): AssignmentSuggestion[] {
  return catalogue
    .map((assignment) => evaluate(assignment, wavenumber, peak, expected))
    .filter((suggestion) => suggestion.supporting.length > 0)
    .sort((a, b) => Number(b.expected === true) - Number(a.expected === true)
      || mismatches(a) - mismatches(b)
      || b.agreement.supporting - a.agreement.supporting
      || a.fit.distance - b.fit.distance
      || narrowestSupportingBand(a, wavenumber) - narrowestSupportingBand(b, wavenumber));
}

/** The sources behind a set of assignments, each once, in the order first met. */
export function sourcesOf(assignments: readonly Assignment[]): SourceMeta[] {
  const sources = new Map<string, SourceMeta>();
  for (const { citations } of assignments) for (const { source } of citations) sources.set(source.id, source);
  return [...sources.values()];
}

/** A reference-list line: "John McMurry. Organic Chemistry. OpenStax, 2023. URL (accessed Dec 9, 2026). CC BY-NC-SA 4.0. Access for free at …" */
export function formatReference(source: SourceMeta): string {
  const accessed = new Date(`${source.retrieved}T00:00:00Z`).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  const parts = [
    source.authors ? `${source.authors}.` : null,
    `${source.title}.`,
    `${source.publisher}${source.year ? `, ${source.year}` : ''}.`,
    `${source.url} (accessed ${accessed}).`,
    `${source.license}.`,
    source.attribution,
  ];
  return parts.filter(Boolean).join(' ');
}
