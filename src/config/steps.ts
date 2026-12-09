// The steps of the workflow, and everything that differs between them, in one table.
//
// Components and the canvas look a step up here instead of testing step ids, so adding
// or changing a step means changing this table, not hunting for `step === 'peaks'`.

export type StepId = 'import' | 'frame' | 'xaxis' | 'yaxis' | 'baseline' | 'peaks' | 'markup' | 'export';
/** The list of items a step edits on the canvas: peaks, baseline anchors or markup. */
export type ItemList = 'points' | 'baseline' | 'markup';
/** Each undo history covers one part of the session. */
export type HistoryKey = 'frame' | 'x' | 'y' | 'baseline' | 'peaks' | 'markup';
/** What a step needs before it can be opened. Each requirement includes the ones before it. */
export type Requirement = 'nothing' | 'image' | 'frame' | 'xaxis' | 'calibration';

export interface Step {
  id: StepId;
  label: string;
  /** What the canvas shows: nothing, the scan as loaded, or the straightened plot. */
  canvas: 'none' | 'scan' | 'plot';
  /** The axis the step calibrates. */
  axis?: 'x' | 'y';
  /** The items the canvas adds, selects, moves and deletes in this step. */
  items?: ItemList;
  /** The undo history that Ctrl+Z works on. */
  history?: HistoryKey;
  /** Rulers and guides are drawn (when switched on in Settings). */
  rulers: boolean;
  /** The step can't be used without the sidebar, so entering it opens the sidebar. */
  needsSidebar: boolean;
  /** The sidebar is docked beside the work area rather than floating over the canvas. */
  docksSidebar: boolean;
  requires: Requirement;
  /** The controls card: what the canvas responds to. In `how`, [Key] is a key cap and · separates alternatives. */
  controls: readonly Control[];
}

export interface Control { action: string; how: string }

const MOD = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';

const control = (action: string, how: string): Control => ({ action, how });

const SELECT_CONTROLS = [
  control('Select', 'Click · Shift+click · drag a box'),
  control('Move', 'Drag · [G], then click'),
  control('Nudge', '[←] [↑] [→] [↓]'),
  control('Delete', '[Delete]'),
];

/** Shown after each step's own controls, on every step with a canvas. */
export const COMMON_CONTROLS: readonly Control[] = [
  control('Fine control', 'Hold [Shift]'),
  control('Zoom', `[${MOD}]+scroll · pinch · [+] [−]`),
  control('Pan', 'Scroll · [Space]+drag'),
  control('Fit to view', '[0]'),
  control('Undo / redo', `[${MOD}+Z] · [${MOD}+Shift+Z]`),
];

const base = { rulers: false, needsSidebar: false, docksSidebar: false, controls: [] } as const;

export const STEPS: readonly Step[] = [
  { ...base, id: 'import', label: 'Import', canvas: 'none', requires: 'nothing' },
  {
    ...base, id: 'frame', label: 'Frame', canvas: 'scan', history: 'frame', requires: 'image',
    controls: [control('Move a corner', 'Drag its handle'), control('Nudge it', '[←] [↑] [→] [↓]')],
  },
  {
    ...base, id: 'xaxis', label: 'X axis', canvas: 'plot', axis: 'x', history: 'x', needsSidebar: true, requires: 'frame',
    controls: [control('Place a tick', 'Drag its line'), control('Nudge it', '[←] [→]')],
  },
  {
    ...base, id: 'yaxis', label: 'Y axis', canvas: 'plot', axis: 'y', history: 'y', needsSidebar: true, requires: 'xaxis',
    controls: [control('Place a tick', 'Drag its line'), control('Nudge it', '[↑] [↓]')],
  },
  {
    ...base, id: 'baseline', label: 'Baseline', canvas: 'plot', items: 'baseline', history: 'baseline', rulers: true, requires: 'calibration',
    controls: [control('Add an anchor', 'Double-click'), ...SELECT_CONTROLS],
  },
  {
    ...base, id: 'peaks', label: 'Peaks', canvas: 'plot', items: 'points', history: 'peaks', rulers: true, requires: 'calibration',
    controls: [control('Add a peak', 'Double-click'), control('Assignments', 'Double-click a peak'), ...SELECT_CONTROLS],
  },
  {
    ...base, id: 'markup', label: 'Markup', canvas: 'plot', items: 'markup', history: 'markup', rulers: true, needsSidebar: true, requires: 'calibration',
    controls: [
      control('Add text', 'Double-click · [T]'), control('Paste a picture', `[${MOD}+V]`), control('Edit or crop', 'Double-click an item'),
      control('Resize', 'Drag a corner'), ...SELECT_CONTROLS,
    ],
  },
  { ...base, id: 'export', label: 'Export', canvas: 'none', needsSidebar: true, docksSidebar: true, requires: 'calibration' },
];

const byId = new Map(STEPS.map((step) => [step.id, step]));

export function stepInfo(id: StepId): Step {
  const step = byId.get(id);
  if (!step) throw new Error(`Unknown step: ${id}`);
  return step;
}

export const isStepId = (id: unknown): id is StepId => byId.has(id as StepId);

/** The next step in the workflow, or null after the last. */
export function nextStep(id: StepId): Step | null {
  return STEPS[STEPS.findIndex((step) => step.id === id) + 1] ?? null;
}
