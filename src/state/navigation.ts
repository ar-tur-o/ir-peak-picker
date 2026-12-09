// Moving between steps.

import type { StepId } from '../config/steps';
import { stepInfo } from '../config/steps';
import { canEnter } from './derived';
import { resetHistory } from './history';
import { session, takeId } from './session';
import { settings } from './settings';
import { closeAssignments, leaveStep } from './ui';

/** Open a step, if it can be opened yet. */
export function goTo(step: StepId) {
  if (!canEnter(step)) return;
  if (step !== session.step) leaveStep();
  closeAssignments();
  if (step === 'baseline' && !session.baseline) createDefaultBaseline();
  if (stepInfo(step).needsSidebar) settings.sidebarOpen = true;
  session.step = step;
}

/** A flat line at 90% of the plot height, for the user to drag onto the real baseline. */
function createDefaultBaseline() {
  session.baseline = [0.03, 0.97].map((u) => ({ id: takeId(), u, v: 0.9 }));
  resetHistory('baseline');
}

/** After loading saved work: a step whose requirements are no longer met falls back to one that can be used. */
export function settleStep() {
  if (!canEnter(session.step)) session.step = session.image ? 'frame' : 'import';
}
