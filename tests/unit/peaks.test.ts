import { describe, expect, it } from 'vitest';
import { baselineAt, classifyIntensity, descriptorList, toAbsorbance } from '../../src/domain/baseline';
import { exportPeaks, exportReferences, toCSV, toMarkdown, toReport, type TableOptions } from '../../src/domain/export-text';
import { formatFixed, peakRows, type Calibration } from '../../src/domain/peaks';
import type { AxisModel } from '../../src/domain/axis';
import type { Peak } from '../../src/domain/types';
import { unitFor } from '../../src/domain/units';

const line = (a: number, b: number): AxisModel => ({
  ok: true, kind: 'linear', error: 0, message: '', toValue: (pos) => a + b * pos, toPos: (value) => (value - a) / b,
});
// X: 4000 at the left edge to 400 at the right; Y: %T from 0 to 100.
const calibration: Calibration = { x: line(4000, -3600), y: line(0, 100), yUnit: 'pctT' };
const thresholds = { strongPercent: 50, weakPercent: 20 };
const peak = (id: number, u: number, v: number, extra: Partial<Peak> = {}): Peak =>
  ({ id, u, v, intensity: null, width: null, shoulder: false, split: false, assignments: [], ...extra });

describe('baseline', () => {
  it('interpolates between anchors and holds flat beyond them', () => {
    const anchors = [{ u: 0.8, v: 0.9 }, { u: 0.2, v: 0.7 }];
    expect(baselineAt(anchors, 0.5)).toBeCloseTo(0.8);
    expect(baselineAt(anchors, 0)).toBeCloseTo(0.7);
    expect(baselineAt(anchors, 1)).toBeCloseTo(0.9);
    expect(baselineAt(null, 0.5)).toBeNull();
  });

  it('turns transmittance into absorbance', () => {
    expect(toAbsorbance(10, 'pctT')).toBeCloseTo(1);
    expect(toAbsorbance(0.5, 'A')).toBe(0.5);
  });

  it('rates intensity against the thresholds', () => {
    expect(classifyIntensity(0.5, thresholds)).toBe('s');
    expect(classifyIntensity(0.3, thresholds)).toBe('m');
    expect(classifyIntensity(0.1, thresholds)).toBe('w');
    expect(classifyIntensity(0, thresholds)).toBeNull();
  });

  it('lists descriptors in report order, leaving out a medium width', () => {
    expect(descriptorList({ intensity: 's', width: 'broad', shoulder: true, split: false })).toEqual(['s', 'br', 'sh']);
    expect(descriptorList({ intensity: 'm', width: 'medium', shoulder: false, split: true })).toEqual(['m', 'split']);
  });
});

describe('peakRows', () => {
  const baseline = [{ id: 1, u: 0, v: 0.9 }, { id: 2, u: 1, v: 0.9 }];
  const points = [peak(10, 0.5, 0.1), peak(11, 0.25, 0.8), peak(12, 0.75, 0.5, { intensity: 'w' })];

  it('gives values, auto intensity, and keeps a chosen intensity', () => {
    const rows = peakRows(points, baseline, calibration, thresholds, { key: 'x', dir: 'desc' });
    expect(rows.map((row) => row.id)).toEqual([11, 10, 12]); // by wavenumber, high to low
    const byId = Object.fromEntries(rows.map((row) => [row.id, row]));
    expect(byId[10].x).toBeCloseTo(2200);
    expect(byId[10].y).toBeCloseTo(10);
    expect(byId[10].baseline).toBeCloseTo(90);
    expect(byId[10].intensity).toBe('s');
    expect(byId[11].intensity).toBe('w');
    expect(byId[12].autoIntensity).toBe('m');
    expect(byId[12].intensity).toBe('w');
  });

  it('leaves intensity unrated without a baseline', () => {
    const rows = peakRows(points, null, calibration, thresholds, { key: 'y', dir: 'asc' });
    expect(rows.map((row) => row.id)).toEqual([10, 12, 11]);
    expect(rows.every((row) => row.autoIntensity === null)).toBe(true);
  });

  it('formats with a fixed number of decimals', () => {
    expect(formatFixed(1715.04, 0)).toBe('1715');
    expect(formatFixed(12.345, 2)).toBe('12.35');
  });
});

describe('text exports', () => {
  const rows = peakRows(
    [peak(1, 0.5, 0.1, { width: 'broad', shoulder: true }), peak(2, 0.75, 0.5, { assignments: ['c=o-stretching-aldehyde', 'c=o-stretching-cyclobutanone', 'not-an-entry'] })],
    [{ id: 3, u: 0, v: 0.9 }, { id: 4, u: 1, v: 0.9 }], calibration, thresholds, { key: 'x', dir: 'desc' });
  const options: TableOptions = {
    xUnit: unitFor('x', 'cm-1'), yUnit: unitFor('y', 'pctT'),
    columns: { x: true, y: true, baseline: false, intensity: true, width: true, notes: true, assignment: false, sources: false },
    formatX: (value) => value.toFixed(0), formatY: (value) => value.toFixed(1),
  };

  it('writes CSV with ASCII units, and only the chosen columns', () => {
    const csv = exportPeaks('csv', rows, options).trim().split('\n');
    expect(csv[0]).toBe('Wavenumber (cm^-1),Transmittance (%T),Intensity,Width,Notes');
    expect(csv[1]).toBe('2200,10.0,strong,broad,shoulder');
  });

  it('lists every assignment, the main one first, and their sources', () => {
    const csv = exportPeaks('csv', rows, { ...options, columns: { ...options.columns, assignment: true, sources: true } }).trim().split('\n');
    expect(csv[0]).toBe('Wavenumber (cm^-1),Transmittance (%T),Intensity,Width,Notes,Assignment,Sources');
    expect(csv[2]).toBe('1300,50.0,medium,,,"C=O stretch, aldehyde; C=O stretch, cyclobutanone",LibreTexts; OpenStax');
  });

  it('lists the references behind the assignments, numbered, or nothing without assignments', () => {
    const references = exportReferences(rows).trim().split('\n');
    expect(references).toHaveLength(2);
    expect(references[0]).toMatch(/^1\. Infrared Spectroscopy Absorption Table\. LibreTexts Chemistry\. https:/);
    expect(references[1]).toMatch(/^2\. John McMurry\. Organic Chemistry\. OpenStax, 2023\. .*CC BY-NC-SA 4\.0\. Access for free at/);
    expect(exportReferences(rows.filter((row) => !row.assignments.length))).toBe('');
  });

  it('quotes CSV cells that need it', () => {
    expect(toCSV([{ title: 'a', align: 'left' }], [['x, "y"']])).toBe('a\n"x, ""y"""\n');
  });

  it('pads a Markdown table so its columns line up', () => {
    const lines = toMarkdown([{ title: 'cm⁻¹', align: 'right' }, { title: 'Note', align: 'left' }], [['1715', 'C=O']]).trim().split('\n');
    expect(lines).toEqual(['| cm⁻¹ | Note |', '| ---: | ---- |', '| 1715 | C=O  |']);
  });

  it('writes the journal-style report line', () => {
    expect(exportPeaks('report', rows, options)).toMatch(/^IR \(cm⁻¹\): 2200 \(s, br, sh\), 1300/);
    expect(toReport('cm⁻¹', [{ value: '1715', descriptors: [] }])).toBe('IR (cm⁻¹): 1715\n');
  });
});
