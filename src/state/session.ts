// The spectrum being worked on: the scan, its frame, calibration, baseline, peaks and markup.
// Saved in the browser (see persistence.ts) so closing the tab loses nothing.
//
// The session is a reactive document. The sidebar's fields edit it with v-model; the canvas
// edits it only through the operations in edits.ts.

import { reactive } from 'vue';
import { isStepId, type StepId } from '../config/steps';
import type { SortOrder } from '../domain/peaks';
import type { Anchor, AxisCalibration, Corners, MarkupItem, Peak, Tick, XUnitId, YUnitId } from '../domain/types';
import type { Settings } from './settings';

export interface ScanInfo { dataUrl: string; width: number; height: number; name: string }

export interface Session {
  step: StepId;
  image: ScanInfo | null;
  corners: Corners | null;
  axes: { x: AxisCalibration<XUnitId>; y: AxisCalibration<YUnitId> };
  /** Anchors in plot coordinates, once the Baseline step has been visited. */
  baseline: Anchor[] | null;
  points: Peak[];
  /** Text, images and structures over the plot, bottom layer first. */
  markup: MarkupItem[];
  nextId: number;
  sort: SortOrder;
  /** The compound the spectrum should be, as SMILES ('' for none): peaks are checked against it. */
  expectedSmiles: string;
}

type Defaults = Pick<Settings, 'xUnit' | 'yUnit' | 'xScale' | 'yScale'>;

const defaultTicks = (): [Tick, Tick, Tick] => [0.05, 0.5, 0.95].map((pos) => ({ pos, value: null })) as [Tick, Tick, Tick];

export function newSession(defaults: Defaults): Session {
  return {
    step: 'import',
    image: null,
    corners: null,
    axes: {
      x: { unit: defaults.xUnit, scale: defaults.xScale, ticks: defaultTicks() },
      y: { unit: defaults.yUnit, scale: defaults.yScale, ticks: defaultTicks() },
    },
    baseline: null,
    points: [],
    markup: [],
    nextId: 1,
    sort: { key: 'x', dir: 'desc' },
    expectedSmiles: '',
  };
}

/** A session as saved by any version of the app, brought up to date. */
export function migrateSession(saved: unknown, defaults: Defaults): Session {
  const session = { ...newSession(defaults), ...(saved as Partial<Session>) };
  if (!isStepId(session.step)) session.step = 'import';
  // Older versions had an automatic "detect" scale; it was removed, so those axes need a scale chosen again.
  for (const axis of Object.values(session.axes)) if ((axis.scale as string) === 'auto') axis.scale = null;
  // nm was removed as an x unit; the same ticks in µm are a thousand times smaller.
  if ((session.axes.x.unit as string) === 'nm') {
    session.axes.x.unit = 'um';
    for (const tick of session.axes.x.ticks) if (typeof tick.value === 'number') tick.value /= 1000;
  }
  // A peak used to have one assignment, or none.
  session.points = session.points.map((point) => {
    const { assignment, ...rest } = point as Peak & { assignment?: string | null };
    return { ...rest, assignments: Array.isArray(rest.assignments) ? rest.assignments : assignment ? [assignment] : [] };
  });
  return session;
}

export const session: Session = reactive(newSession({ xUnit: 'cm-1', yUnit: 'pctT', xScale: null, yScale: null }));

/** Replace the whole session (a new image, or one loaded from storage). */
export function replaceSession(next: Session) {
  Object.assign(session, next);
}

/** A fresh id for a new peak, anchor or markup item. */
export const takeId = () => session.nextId++;
