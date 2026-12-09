# Architecture

How the code is organized, and the rules that keep state safe. For how the app looks and reads, see [DESIGN.md](DESIGN.md).

## Layers

Each folder under `src/` may import from the ones above it in this list, never from the ones below.

| Layer | What it holds | May use |
|---|---|---|
| `config` | Constants with one home: `layout.ts` (sizes shared by CSS and code) and `steps.ts` (the table of steps) | nothing |
| `data` | Reference data as JSON: the assignment catalogue and one file per source (`data/assignments/README.md`) | nothing |
| `domain` | Pure calculations on plain data: geometry, axis fitting, baseline and intensity, peak rows, text exports, assignments, units | `config`, `data` |
| `media` | Images and files: loading, straightening, picture pyramids, SMILES drawings, the sample spectrum | `domain` |
| `render` | Konva drawing shared by the canvas and the PNG export (markup nodes, the export's layers) | `domain`, `media` |
| `state` | The app's state and the only functions that change it | the above |
| `canvas` | The interactive canvas. It imports **no** state: the app hands it what to read and what it may change | `domain`, `media`, `render`, and `state`'s types |
| `ui` | Vue components, sidebar panels and composables | everything |

`main.ts` loads saved work, starts the state's watchers, mounts the app, and nothing else.

## State

There are three kinds of state, each with its own module and rules.

**`session`** (`state/session.ts`): the user's work: the scan, frame, axes, peaks, markup. It is saved, it has undo, and everything else is worked out from it. Panels edit its fields directly through `v-model` (a field is its own best interface); structural changes (adding, deleting, moving items) go through the functions in `state/items.ts` so selection and undo stay consistent. `migrateSession` brings work saved by any older version up to date.

**`settings`** (`state/settings.ts`): preferences. Saved, no undo. `migrateSettings` validates every saved value and fills in defaults for options added later.

**`ui`** (`state/ui.ts`): short-lived state: selection, the canvas's current gesture, the open menu, toasts. Never saved. The reactive object is private to its module; everyone else gets `ui`, a `readonly` view, and changes it through named actions (`select`, `setGesture`, `openAssignments`, `toast`, …). A stray write fails instead of silently changing the app.

Everything else is **derived**, not stored: `state/derived.ts` holds the computed values (axis models, peak rows, units, formatting), and `state/scan.ts` the straightened plot image, rebuilt lazily when the frame changes. Nothing keeps a copy of a value that can be worked out.

**Rules that keep state consistent** run as watchers, started once by `main.ts` after saved work is loaded:

- `state/history.ts`: one undo history per kind of change (frame, each axis, baseline, peaks, markup); the current step picks which one Undo uses. While a gesture is under way nothing is recorded; it is committed when `ui.gesture` returns to `idle`, so a drag, a `G` move or a run of nudges is one step. Leaving a step commits what was waiting, so quick step changes never split an undo step.
- `state/rules.ts`: ends cropping when the selection or step changes; removes a text item left empty when it is deselected.
- `state/persistence.ts`: saves settings at once and the session after a short pause.
- `state/navigation.ts`: `goTo` is the only way to change step; it clears what belongs to the old step (`leaveStep`) and sets up the new one.

### The gesture state machine

`ui.gesture` is one of `idle | drag | grab | nudge`, replacing separate flags that could disagree. Inside the canvas, the gesture in progress is a discriminated union (`CanvasGesture` in `canvas/input/gestures.ts`): `pan`, `corner`, `tick`, `items`, `grab`, `box`, `resize`, `crop`. Each variant carries exactly the data it needs (a drag's origins, a box's start), so there is no "current drag target" field to forget to clear. Pointer moves, key presses and the end of the gesture all switch on the one value.

## The canvas

`canvas/plot-canvas.ts` exports `createPlotCanvas(elements, reads, edits)`, which returns a small facade:

```ts
interface PlotCanvas {
  show(background); fit(); zoomBy(factor);
  clientPointOf(id); viewCentrePlot(); toClient(world);
  destroy();
}
```

Its contract with the app is `canvas/context.ts`: `CanvasReads` (read-only views of the session, settings, the bits of `ui` it draws, the current step, and how much of the canvas the floating sidebar covers, on the right or as a sheet along the bottom) and `CanvasEdits` (every change it may make, by name). `ui/workspace.ts` is the one place that wires the two together. The canvas can be read, and tested, without the rest of the app.

Inside, the concerns are split:

| File | Concern |
|---|---|
| `camera.ts` | Zoom and pan: screen ↔ world coordinates |
| `scene/` | What is drawn: frame, ticks, baseline, points, markup, selection box, rulers. One file per part |
| `input/gestures.ts` | What a press starts, and how each gesture moves things |
| `input/precision.ts` | Shift for fine control: the point moves by the cursor's movement times the speed |
| `input/nudge.ts` | Arrow keys: step size, speed-up when held, settling |
| `loupe.ts` | The magnifier |
| `theme.ts` | Canvas colors from the CSS theme variables |

**Targeted redraws.** Each scene part draws into its own Konva group inside a Vue `watchEffect`, so the state it reads while drawing is exactly what it watches. Dragging a peak redraws the peaks, not the markup or the baseline; changing a markup color redraws the markup only. The parts are listed once, bottom to top, in `scene/index.ts`, each with the steps it shows in.

## Assignments

The reference data (`src/data/assignments`) has three layers:

1. **Catalogue** (`entries.json`): *what* a band can be assigned to: bond, vibration, compound class, qualifier, its `parent` (the general entry it is one kind of: a ketone C=O is a carbonyl C=O), whether it is an `artifact` (atmospheric CO₂), and `smarts`, patterns that find its group in a structure. No numbers. Ids are stable, since saved peaks refer to them.
2. **Sources** (one JSON file each): a header (title, licence, URL, date) and rows giving the source's own bands, intensity and shape, each tagged with a catalogue id.
3. **At load** (`domain/assignment-data.ts`): rows are grouped into one `Citation` per source per entry (`buildCatalogue`). A source that only describes an entry's parent (OpenStax gives one "amide" row) is cited for the entry as *general*: it adds agreement where the entry's own sources place the peak, but never sets its range, intensity or shape.

`suggestAssignments` evaluates every entry against a peak: an entry is suggested if any source's band contains it (most inclusive), and ranked by disagreements with the peak's intensity and width, then by how many sources agree, then by distance and band width. Sources are never ranked against each other; each keeps its own numbers. With an expected compound, the entries it contains are marked (`expected`) but not moved: ranking by the structure would invite confirming it rather than reading the peak.

A peak stores `assignments: string[]`, catalogue ids with the main one first. Saved work from before (`assignment: string | null`) is migrated in `migrateSession`. Peak rows carry the resolved `Assignment`s; the exports format them (labels, a Sources column, and the References box).

## The expected compound

A SMILES typed above the peak list (`session.expectedSmiles`) is read by RDKit.js, a WebAssembly build of RDKit loaded on first use (`media/rdkit.ts`). `media/chemistry.ts` parses it, matches every entry's SMARTS (`createMatcher`) and draws it with atoms highlighted (`drawStructure`). `domain/structure.ts` turns the matches into the check (`checkStructure`), pure and testable:

- **Expected**: entries whose pattern matches, and their ancestors.
- **Missing**: the most specific matched entries, grouped as alternatives when they sit on the same bond (bond, vibration and first matched atom): a group is reported if one of them is diagnostic (a source calls a band above `STRUCTURE_CHECK.above` strong) and no peak lies in any of their bands.
- **Unexplained**: peaks above the threshold that no expected entry's band, nor an artifact's, contains.

`ui/composables/structure.ts` ties it together: it reads the structure when the SMILES changes, recomputes the check as peaks move, and redraws with `ui.highlightAtoms`, which hovering a suggestion, an assignment or a hint sets.

**SMARTS conventions** (checked by `tests/unit/chemistry.test.ts`, which also runs every pattern on a table of known molecules, caffeine among them):

- A pattern starts with the two atoms of the vibrating bond, so a match's first atoms are the bond.
- Atoms that can be aromatic are written by atomic number (`#6`, `#7`): RDKit reads caffeine's ring as aromatic, so `C(=O)N` would miss its carbonyls.
- Cis and trans patterns use `/` and `\` and are matched with stereochemistry; a double bond whose geometry the SMILES leaves out matches both.

## Single sources

- **Layout sizes** (float gap, corner radius, ruler sizes, the magnifier, the narrow breakpoint, the sidebar's default width): `config/layout.ts`. `applyLayoutVariables` hands them to the stylesheet as CSS variables (`--float-gap`, `--ruler-top`, …); narrow-window styles hang off `.app.narrow`, set from the same constant, so CSS and code can't disagree.
- **Steps**: `config/steps.ts`. Each step's label, what the canvas shows, which axis or list of items it edits, its undo history, whether it has rulers, what it needs before it can be entered, and its rows in the controls card. Adding a step is one entry there and one panel component.

## The UI

`ui/App.vue` lays out the top bar, the canvas stage and the sidebar. `ui/components/SideBar.vue` picks the current step's panel from `ui/panels/`. Composables in `ui/composables/` hold the UI's logic that isn't markup: layout (sidebar, controls card, narrow windows), keyboard shortcuts, importing, exporting, markup actions, theme.

Each module exports only what others use. In Vue components, state that only the template needs stays in `<script setup>`; a component that must be driven from outside exposes one method (`SettingsDialog`'s `open`) rather than its element.

## Tests

- **Unit** (`tests/unit`, Vitest): the `domain` calculations and the settings and session migrations.
- **End-to-end** (`tests/e2e`, Playwright): the built app in Chromium, step by step. They block every request off the app's own origin (the app must work offline) and fail on any console error. They read state through `window.irPeakPicker` and change it only for set-up that would take many steps through the UI.

`npm run check` runs typecheck, lint and unit tests; `npm run test:e2e` runs the end-to-end tests against `npm run build`'s output. CI runs both.
