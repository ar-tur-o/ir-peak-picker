// Checks on the reference data in src/data/assignments: the JSON files are typed
// loosely when imported, so these make sure they match the types and each other.
import { describe, expect, it } from 'vitest';
import { bandMargin, INTENSITY_SCALE, type Band } from '../../src/domain/assignments';
import { CATALOGUE, ENTRIES, SOURCES } from '../../src/domain/assignment-data';

const overlaps = (a: Band, b: Band) => a.low - bandMargin(a) <= b.high + bandMargin(b) && b.low - bandMargin(b) <= a.high + bandMargin(a);

describe('the catalogue', () => {
  it('has unique ids and the fields of an entry', () => {
    const ids = ENTRIES.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of ENTRIES) {
      expect(entry.bond && entry.vibration && entry.compound, entry.id).toBeTruthy();
      expect(entry.qualifier === null || typeof entry.qualifier === 'string', entry.id).toBe(true);
    }
  });

  it('has every entry cited by at least one source of its own', () => {
    expect(CATALOGUE.filter((a) => !a.citations.some((c) => !c.general)).map((a) => a.entry.id)).toEqual([]);
  });

  it('names parents that exist, without loops', () => {
    const ids = new Set(ENTRIES.map((entry) => entry.id));
    for (const entry of ENTRIES) {
      if (entry.parent) expect(ids.has(entry.parent), entry.id).toBe(true);
      const seen = new Set([entry.id]);
      for (let p = entry.parent; p; p = ENTRIES.find((e) => e.id === p)?.parent ?? null) {
        expect(seen.has(p), `${entry.id} loops`).toBe(false);
        seen.add(p);
      }
    }
  });
});

describe.each(SOURCES.map((file) => [file.source.id, file] as const))('the %s source', (_, { source, rows }) => {
  it('says where it is from and under what licence', () => {
    for (const key of ['id', 'short', 'title', 'publisher', 'url', 'license', 'licenseUrl', 'retrieved', 'changes'] as const) {
      expect(source[key], key).toBeTruthy();
    }
    expect(source.retrieved).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('tags every row with a known entry', () => {
    const ids = new Set(ENTRIES.map((entry) => entry.id));
    expect(rows.filter((row) => !ids.has(row.entry)).map((row) => row.entry)).toEqual([]);
  });

  it('writes bands low to high, on the shared intensity and shape scales', () => {
    for (const row of rows) {
      expect(row.bands.length, row.entry).toBeGreaterThan(0);
      for (const band of row.bands) expect(band.low, row.entry).toBeLessThanOrEqual(band.high);
      expect(row.intensity === null || INTENSITY_SCALE.includes(row.intensity), row.entry).toBe(true);
      expect(row.shape === null || row.shape === 'sharp' || row.shape === 'broad', row.entry).toBe(true);
    }
  });
});

describe('agreement between sources', () => {
  // A source whose bands for an entry are all far from another source's most likely
  // tagged a row with the wrong entry. (One band missing is not a disagreement: a
  // source may give only the main band, as OpenStax does for nitro compounds.)
  it("has some band of each source's for an entry near a band of each other source's", () => {
    const problems: string[] = [];
    for (const { entry, citations: all } of CATALOGUE) {
      const citations = all.filter((citation) => !citation.general); // a general source's range is meant to be wider
      for (const citation of citations) {
        const ours = citation.rows.flatMap((row) => row.bands);
        for (const other of citations) {
          const theirs = other.rows.flatMap((row) => row.bands);
          if (other !== citation && !ours.some((a) => theirs.some((b) => overlaps(a, b)))) {
            problems.push(`${entry.id}: ${citation.source.id} vs ${other.source.id}`);
          }
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
