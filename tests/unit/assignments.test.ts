import { describe, expect, it } from 'vitest';
import { ASSIGNMENTS, formatBand, suggestAssignments } from '../../src/domain/assignments';

describe('assignments', () => {
  it('has unique ids and bands written low to high', () => {
    const ids = ASSIGNMENTS.map((entry) => entry.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of ASSIGNMENTS) for (const [low, high] of entry.bands) expect(low).toBeLessThanOrEqual(high);
  });

  it('suggests a carbonyl for a strong sharp peak near 1715 cm⁻¹, first', () => {
    const suggestions = suggestAssignments(1715, { intensity: 's', width: 'sharp' });
    expect(suggestions.length).toBeGreaterThan(0);
    expect(suggestions[0].mismatches).toBe(0);
    expect(suggestions.some(({ entry }) => /C=O/.test(entry.group ?? '') || /carbonyl|ketone/i.test(entry.compound))).toBe(true);
    // Best first: no suggestion ranks above one with fewer mismatches.
    suggestions.forEach((s, i) => i && expect(s.mismatches).toBeGreaterThanOrEqual(suggestions[i - 1].mismatches));
  });

  it('suggests nothing far outside every band', () => {
    expect(suggestAssignments(5000)).toEqual([]);
  });

  it('formats a band high to low, as IR ranges are written', () => {
    expect(formatBand([1700, 1725])).toBe('1725–1700');
  });
});
