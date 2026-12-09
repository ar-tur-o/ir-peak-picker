import { describe, expect, it } from 'vitest';
import {
  buildCatalogue, evaluate, formatBand, formatIntensity, formatReference, sourcesOf, suggestAssignments,
  type CatalogueEntry, type SourceFile, type SourceMeta, type SourceRow,
} from '../../src/domain/assignments';
import { CATALOGUE } from '../../src/domain/assignment-data';

const meta = (id: string): SourceMeta => ({
  id, short: id.toUpperCase(), title: `Table ${id}`, authors: null, publisher: 'Pub', year: null, url: `https://example.org/${id}`,
  license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/', retrieved: '2026-12-09', attribution: null, changes: '',
});
const entry = (id: string, parent: string | null = null): CatalogueEntry =>
  ({ id, bond: 'C=O', vibration: 'stretching', compound: id, qualifier: null, parent, artifact: false, smarts: null });
const row = (entryId: string, low: number, high: number, intensity: SourceRow['intensity'] = null, shape: SourceRow['shape'] = null): SourceRow =>
  ({ entry: entryId, location: null, bands: [{ low, high }], intensity, intensityText: intensity, shape, note: null });

// The example from the design discussion: A says medium at 1785–1780, B says medium-strong at 1790–1785.
const sources: SourceFile[] = [
  { source: meta('a'), rows: [row('x', 1780, 1785, 'm'), row('wide', 1700, 1800)] },
  { source: meta('b'), rows: [row('x', 1785, 1790, 'm-s'), row('broad-one', 1770, 1790, 's', 'broad')] },
];
const catalogue = buildCatalogue([entry('x'), entry('wide'), entry('broad-one'), entry('uncited')], sources);

describe('building the catalogue', () => {
  it('gives each entry one citation per source that lists it', () => {
    const x = catalogue.find((a) => a.entry.id === 'x')!;
    expect(x.citations.map((c) => c.source.id)).toEqual(['a', 'b']);
    expect(catalogue.find((a) => a.entry.id === 'uncited')!.citations).toEqual([]);
  });
});

describe('matching a peak', () => {
  const x = catalogue.find((a) => a.entry.id === 'x')!;

  it('counts the sources whose bands contain the peak', () => {
    expect(evaluate(x, 1785).agreement).toEqual({ supporting: 2, total: 2 });
    expect(evaluate(x, 1772).agreement).toEqual({ supporting: 1, total: 2 }); // within A's margin only
    expect(evaluate(x, 1700).agreement).toEqual({ supporting: 0, total: 2 });
  });

  it('merges the sources into an envelope and an intensity span', () => {
    const s = evaluate(x, 1785);
    expect(s.envelope).toEqual({ low: 1780, high: 1790 });
    expect(formatIntensity(s.intensity)).toBe('m–s');
    expect(s.fit.inside).toBe(true);
    expect(evaluate(x, 1775).fit).toMatchObject({ inside: false, distance: 5 });
  });

  it('flags an intensity or shape that no source agrees with', () => {
    expect(evaluate(x, 1785, { intensity: 's' }).fit.intensityMismatch).toBe(false); // B: m–s
    expect(evaluate(x, 1785, { intensity: 'w' }).fit.intensityMismatch).toBe(true);
    const broad = catalogue.find((a) => a.entry.id === 'broad-one')!;
    expect(evaluate(broad, 1780, { width: 'sharp' }).fit.shapeMismatch).toBe(true);
    expect(evaluate(broad, 1780, { width: 'broad' }).fit.shapeMismatch).toBe(false);
  });

  it('ranks by fit to the peak, then agreement, then the narrower band', () => {
    expect(suggestAssignments(catalogue, 1785).map((s) => s.entry.id)).toEqual(['x', 'broad-one', 'wide']);
    // A weak peak: x (m–s, two sources) and broad-one (s) disagree; wide gives no intensity, so it fits best.
    expect(suggestAssignments(catalogue, 1785, { intensity: 'w' }).map((s) => s.entry.id)).toEqual(['wide', 'x', 'broad-one']);
    expect(suggestAssignments(catalogue, 1750).map((s) => s.entry.id)).toEqual(['wide']);
    expect(suggestAssignments(catalogue, 5000)).toEqual([]);
  });
});

describe('general sources', () => {
  // B describes only the general class; A describes the narrow entry itself.
  const general = buildCatalogue([entry('class'), entry('narrow', 'class')], [
    { source: meta('a'), rows: [row('narrow', 1740, 1750, 's')] },
    { source: meta('b'), rows: [row('class', 1670, 1780, 'm')] },
  ]);
  const narrow = general.find((a) => a.entry.id === 'narrow')!;

  it('are cited for the narrower entries, marked general', () => {
    expect(narrow.citations.map((c) => [c.source.id, c.general?.id ?? null])).toEqual([['a', null], ['b', 'class']]);
  });

  it('add their agreement only where the entry\'s own sources place the peak', () => {
    expect(evaluate(narrow, 1745).agreement).toEqual({ supporting: 2, total: 2 });
    expect(evaluate(narrow, 1700).agreement).toEqual({ supporting: 0, total: 2 }); // in B's general range only
    expect(suggestAssignments(general, 1700).map((s) => s.entry.id)).toEqual(['class']);
  });

  it('leave the entry\'s range and intensity to its own sources', () => {
    const s = evaluate(narrow, 1745);
    expect(s.envelope).toEqual({ low: 1740, high: 1750 });
    expect(formatIntensity(s.intensity)).toBe('s');
  });
});

describe('with an expected structure', () => {
  it('marks the groups the structure contains, without changing the order', () => {
    const plain = suggestAssignments(catalogue, 1785).map((s) => s.entry.id);
    expect(plain).toEqual(['x', 'broad-one', 'wide']);
    // 'wide' fits worst; being in the structure doesn't move it up.
    const withStructure = suggestAssignments(catalogue, 1785, {}, new Set(['wide']));
    expect(withStructure.map((s) => [s.entry.id, s.expected])).toEqual([['x', false], ['broad-one', false], ['wide', true]]);
    expect(suggestAssignments(catalogue, 1785)[0].expected).toBeNull();
  });
});

describe('citations and references', () => {
  it('lists each source once', () => {
    expect(sourcesOf(catalogue).map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('writes a reference line', () => {
    expect(formatReference(meta('a'))).toBe('Table a. Pub. https://example.org/a (accessed Dec 9, 2026). CC BY 4.0.');
  });

  it('formats a band high to low, as IR ranges are written', () => {
    expect(formatBand({ low: 1700, high: 1725 })).toBe('1725–1700');
    expect(formatBand({ low: 1690, high: 1690 })).toBe('1690');
    expect(formatBand({ low: 680, high: 720, bracketed: true })).toBe('(720–680)');
  });
});

describe('with the real data', () => {
  it('suggests an aliphatic ketone for a strong sharp peak at 1715 cm⁻¹, agreed by both sources', () => {
    const suggestions = suggestAssignments(CATALOGUE, 1715, { intensity: 's', width: 'sharp' });
    const ketone = suggestions.find((s) => s.entry.id === 'c=o-stretching-aliphatic-ketone-or-cyclohexanone-or-cyclopentenone')!;
    expect(ketone.agreement).toEqual({ supporting: 2, total: 2 });
    expect(suggestions[0].agreement.supporting).toBe(2);
    // The weak aromatic overtone (2000–1650, both sources) covers 1715 too, but ranks below a
    // strong carbonyl that only one source lists, since it disagrees with the peak's intensity.
    const ids = suggestions.map((s) => s.entry.id);
    const carbonyl = ids.indexOf('c=o-stretching-carbonyl'); // OpenStax only
    expect(carbonyl).toBeGreaterThanOrEqual(0);
    expect(ids.indexOf('c-h-bending-aromatic-compound-overtone')).toBeGreaterThan(carbonyl);
  });
});
