import { describe, expect, it } from 'vitest';
import { migrateSession } from '../../src/state/session';
import { DEFAULT_SETTINGS, migrateSettings } from '../../src/state/settings';

const defaults = { xUnit: 'cm-1', yUnit: 'pctT', xScale: null, yScale: null } as const;

describe('migrateSettings', () => {
  it('fills in defaults and drops values of the wrong kind', () => {
    const settings = migrateSettings({ xDecimals: 2, showRulers: 'yes', theme: 'neon', unknown: 1 });
    expect(settings.xDecimals).toBe(2);
    expect(settings.showRulers).toBe(DEFAULT_SETTINGS.showRulers);
    expect(settings.theme).toBe(DEFAULT_SETTINGS.theme);
    expect(settings).not.toHaveProperty('unknown');
  });

  it('merges nested options so new ones get their defaults', () => {
    const settings = migrateSettings({ exportColumns: { notes: false, bogus: true }, exportImage: { scale: 3 } });
    expect(settings.exportColumns).toEqual({ ...DEFAULT_SETTINGS.exportColumns, notes: false });
    expect(settings.exportImage).toEqual({ ...DEFAULT_SETTINGS.exportImage, scale: 3 });
  });

  it('brings old settings up to date', () => {
    const settings = migrateSettings({
      exportImage: { labels: 'none' }, showCursorGuides: false, showSelectionGuides: false, sidebarWidth: 400,
    });
    expect(settings.exportImage).toMatchObject({ peakLabels: false, labels: 'wavenumber' });
    expect(settings.showGuides).toBe(false);
    expect(settings.sidebarWidth).toBe(DEFAULT_SETTINGS.sidebarWidth);
  });

  it('starts from defaults for anything that is not an object', () => {
    expect(migrateSettings(null)).toEqual(migrateSettings({}));
  });
});

describe('migrateSession', () => {
  it("turns a peak's single assignment into a list", () => {
    const point = { id: 1, u: 0.5, v: 0.5, intensity: null, width: null, shoulder: false, split: false };
    const { points } = migrateSession({ points: [{ ...point, assignment: 'c=o-stretching-aldehyde' }, { ...point, id: 2, assignment: null }, { ...point, id: 3 }] }, defaults);
    expect(points.map((p) => p.assignments)).toEqual([['c=o-stretching-aldehyde'], [], []]);
    expect(points[0]).not.toHaveProperty('assignment');
    expect(migrateSession({ points: [{ ...point, assignments: ['a', 'b'] }] }, defaults).points[0].assignments).toEqual(['a', 'b']);
  });

  it('replaces an unknown step', () => {
    expect(migrateSession({ step: 'calibrate' }, defaults).step).toBe('import');
  });

  it("clears the removed 'auto' scale and converts nm ticks to µm", () => {
    const saved = {
      axes: {
        x: { unit: 'nm', scale: 'auto', ticks: [{ pos: 0, value: 2500 }, { pos: 0.5, value: null }, { pos: 1, value: 25000 }] },
        y: { unit: 'pctT', scale: 'linear', ticks: [{ pos: 0, value: 0 }, { pos: 0.5, value: null }, { pos: 1, value: 100 }] },
      },
    };
    const session = migrateSession(saved, defaults);
    expect(session.axes.x.unit).toBe('um');
    expect(session.axes.x.scale).toBeNull();
    expect(session.axes.x.ticks.map((tick) => tick.value)).toEqual([2.5, null, 25]);
    expect(session.axes.y.scale).toBe('linear');
  });
});
