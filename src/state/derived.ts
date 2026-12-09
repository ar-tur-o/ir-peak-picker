// Values worked out from the session and settings. Computed once and shared, so the
// sidebar, the canvas and the exports all agree.

import { computed } from 'vue';
import { stepInfo, type Requirement, type StepId } from '../config/steps';
import { fitAxis, type AxisFit, type AxisModel } from '../domain/axis';
import { frameProblem } from '../domain/geometry';
import { anchorRows, formatFixed, peakRows, type Calibration } from '../domain/peaks';
import { unitFor } from '../domain/units';
import { session } from './session';
import { settings } from './settings';

export interface AxisModels { x: AxisFit; y: AxisFit }

export const models = computed<AxisModels>(() => ({
  x: fitAxis(session.axes.x.ticks, session.axes.x.scale, { checkTick: settings.checkTick }),
  y: fitAxis(session.axes.y.ticks, session.axes.y.scale, { checkTick: settings.checkTick }),
}));

/** Both axes calibrated: the models, ready to convert positions to values. */
export const calibration = computed<Calibration | null>(() => {
  const { x, y } = models.value;
  return x.ok && y.ok ? { x: x as AxisModel, y: y as AxisModel, yUnit: session.axes.y.unit } : null;
});

export const xUnit = computed(() => unitFor('x', session.axes.x.unit));
export const yUnit = computed(() => unitFor('y', session.axes.y.unit));

export const frameError = computed(() => (session.corners ? frameProblem(session.corners) : null));

/** Peaks with their values, in the order chosen in the Peaks step. */
export const rows = computed(() => (calibration.value
  ? peakRows(session.points, session.baseline, calibration.value, settings, session.sort) : []));

/** Baseline anchors with their values. */
export const baselineRows = computed(() => (calibration.value ? anchorRows(session.baseline, calibration.value) : []));

export const formatX = (value: number) => formatFixed(value, settings.xDecimals);
export const formatY = (value: number) => formatFixed(value, settings.yDecimals);

const met = computed<Record<Requirement, boolean>>(() => {
  const image = !!session.image;
  const frame = image && !frameError.value;
  const xaxis = frame && models.value.x.ok;
  return { nothing: true, image, frame, xaxis, calibration: xaxis && models.value.y.ok };
});

/** Whether a step can be opened yet. */
export const canEnter = (step: StepId) => met.value[stepInfo(step).requires];

/** The current step's entry in the step table. */
export const currentStep = computed(() => stepInfo(session.step));
