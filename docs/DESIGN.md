# Design guide

How the IR Peak Picker interface is put together, and the rules a new feature follows. When a change breaks a rule here, either fix the change or update this file in the same commit.

## Principles

- **A quiet work tool.** No decoration. The spectrum is the picture, shown as large as the window allows.
- **One way to do each thing.** A new feature reuses the patterns below before it adds a new one.
- **Say what happened and what to do next.** Every message, label and help line is written for someone doing the task, not for the developer.

## Visual language

| | |
|---|---|
| Colors | White panels (`--panel`), graphite ink (`--ink`), a paper-grey bed under the canvas (`--bed`). Teal (`--teal`) means calibration, focus and links. Orange (`--accent`) means peaks and selection, and nothing else. Warning yellow and danger red appear only in callouts and field errors. |
| Themes | Light and dark, chosen in Settings → Appearance: Device (the default, follows the system), Light or Dark. Every color is a `light-dark()` variable in `:root`; never hard-code a color in a rule. Colors drawn on the canvas come from the same variables (see `src/canvas/theme.ts`). |
| Type | IBM Plex Sans for text, IBM Plex Mono for every number, unit value and key cap. |
| Spelling | American English (color, labeled, center), sentence case for titles, labels and buttons. |

## Layout

The work area under the header has two layers.

1. **The canvas** fills the whole area. It never resizes because of the sidebar.
2. **Floating cards** sit on top of it. They all use the frosted-glass style (below), sit `--float-gap` (8px) from the edges and from each other, and have the `--float-radius` (8px) corners. These sizes, the rulers' and the magnifier's are set once, in `src/config/layout.ts`, which hands them to the stylesheet as CSS variables; never repeat the number in CSS or code.

| Card | Where | Notes |
|---|---|---|
| Toolbar | Top left, inside the rulers when they show | Undo/redo, zoom, Fit. Nothing else: panels open and close from their own corners. |
| Controls card | Bottom left, inside the left ruler when it shows | What the canvas responds to in this step. Clicks pass through it, except on its ×. Closed, it leaves a **Controls** button in the same corner. Steps aside while the magnifier shows. |
| Sidebar | Right edge, full height; just below the top ruler when rulers show, level with the toolbar | Resizable by dragging its left edge; double-click resets. Its × closes it and leaves an icon button in the top-right corner, where the × was. Ctrl+\\ toggles it. |
| Menus over the canvas (Possible assignments) | Next to what they belong to, never under the sidebar | Placed in the uncovered part of the canvas. |
| Drop card (Import) | Centered in the uncovered part | |

**The uncovered part.** The sidebar hides the right of the canvas (`--cover-right` in CSS, `coveredRight` in JS). Anything placed "in the middle of the view" uses the uncovered part: Fit, zoom buttons and keys, new markup, the loupe, canvas chips, the drop zone, menu placement. Fit also leaves room for the toolbar at the top.

**The camera stays put.** Opening, closing or resizing the sidebar, and resizing the window, never move or rescale the view. The view only fits itself when an image is first shown, when a step asks for it, or when the user presses Fit or `0`.

**Import and Export** have no canvas: the drop area and the export preview fill the part of the work area the sidebar card leaves uncovered (`--cover-right`), so they sit side by side with it. The sidebar floats as on every other step.

**Open and close.** A floating panel that can be closed has an × in its top-right corner. Closing it leaves a small button in the same corner of the canvas (an icon for the sidebar, the word "Controls" for the controls card), so opening and closing happen in the same spot. Every one also has a key (Ctrl+\\, `?`), named in the button's tooltip.

**All four corners are pinned.** Toolbar top left, controls bottom left, the sidebar (or its button) top right, measured from the canvas edges and the rulers, never from each other. Nothing jumps when the sidebar opens, closes or resizes.

**The magnifier** (loupe) shows while a frame corner or axis tick is dragged. It is centered on the handle being placed (the corner, or where the tick line meets its axis), not on the pointer, and sits in the bottom corner of the uncovered part away from the pointer. While it shows, the controls card and its button are hidden.

**Precision.** Shift always means *slower*, by the same quarter (`PRECISION` in `src/canvas/input/precision.ts`): dragging and `G` move a quarter as far as the mouse, and Shift+arrow nudges a quarter as far as an arrow. The point moves by the cursor's movement times the speed, never to the cursor's position: the cursor stays an ordinary cursor, and the point lags behind it while Shift is held. Movement is measured from the cursor's positions only, which every browser reports alike; pointer lock is not used, because the raw movement it reports is scaled differently from browser to browser. Nudges are measured in screen pixels at the current zoom (4 per arrow), so a step is always visible and zooming in makes it finer; a held arrow speeds up 2x after 0.5 s and 4x after 1 s. A run of nudges is one undo step. A new draggable thing gets all of this by being a gesture in `src/canvas/input/gestures.ts`: the canvas runs every gesture through the same precision pointer and nudger.

**Narrow screens (760px and under, `LAYOUT.narrowMaxWidth`).** Styles for them hang off the `.app.narrow` class, set from the same constant, never an `@media` query. The canvas still fills the work area; the sidebar is a frosted sheet over its bottom half (`LAYOUT.sheet`), flush with the sides and the bottom, with its top corners rounded. Because the sheet's × is far from the top-right corner, the sidebar button stays there while the sheet is open and toggles it. Fitting, the magnifier, menus and the controls button keep clear of the sheet, as they keep clear of the sidebar card on wide screens. The controls card starts hidden.

## Frosted glass

Every card that floats over the canvas uses the `.glass` class: the panel color at 82% opacity, a 14px blur, a hairline border, the float radius and a soft shadow. Content that sticks while the sidebar scrolls (the peak table header, the selected-item editor) is see-through and blurred too, so it doesn't show up as a solid block.

**Not frosted, on purpose:**

- Canvas chips ("Moving 2…", "Cropping…", "Loading image…") and toasts: solid ink, because they are status, not menus.
- The loupe: it must show the true pixels.
- Dialogs (Settings): they sit over a dimmed page, not over the canvas.
- Form controls inside a card (inputs, selects, buttons): solid, so they read as controls.

A new floating element gets `.glass` and a place in the table above. It never uses `position: fixed` with hard-coded offsets, so it stays clear of the sidebar.

## Sidebar panels

Every step's panel has the same parts, in this order. Leave out a part a step doesn't need; never reorder them.

1. **Title**, matching the step's tab. A count of items (Peaks 4) or a subtitle (X axis · Wavenumber) may follow it.
2. **Instructions** in plain text: what to do on the canvas, one or two sentences. No box, no "Tip:".
3. **Content.** Fields, lists, tables. Help for a field goes directly under it as `.help` (small, muted). An error for a field appears in the same place as `.help.error`.
4. **Status callouts** (`.callout`), only for the state of the step: `info`, `success`, `warning`, `error`. Not for instructions.
5. **Next button**: one `primary` button named after the next step with an arrow, e.g. **Y axis →**. No "Next:" and no explainer above it. Export ends with Copy instead.

Shared pieces:

- **Empty lists** use `.empty-state`: "No peaks yet. Double-click the spectrum to add one."
- **The selected item** is edited in an `.editor` card ("Selected text", "2 peaks selected"). In long lists it sticks to the bottom (`.editor.sticky`).
- **Canvas controls belong in the controls card**, not in the sidebar. The sidebar only explains list-only gestures (Ctrl/Shift+click rows, drag to reorder) in one `.help` line under the list.

## Buttons

- One `primary` (filled) button per panel: the next step, or the main action (Copy).
- Everything else is outlined (default). `ghost` is for the header only, `link` for inline text actions.
- A mode that stays on (Crop) uses `button.toggle.on`; a toolbar toggle uses `.tool.on` with `aria-pressed`.
- A button that opens a file picker ends in "…" ("Choose an image…").
- Toolbar buttons are icons with a `title` and `aria-label` that name the key ("Zoom in (+)"). Text toolbar buttons use `.tool.text`.

## The controls card

- Its rows come from the step's `controls` in `src/config/steps.ts`, followed by `COMMON_CONTROLS`. A new canvas gesture adds a row there, in the same commit.
- Each row is an action ("Move") and how ("Drag · [G], then click"). `[Key]` becomes a key cap, `·` separates alternatives, and the modifier is Ctrl or ⌘ depending on the platform.
- It is shown on steps with a canvas, not on Import or Export. Its ×, the **Controls** button or `?` hides and shows it, and the choice is saved (`settings.showControls`; `null` means on for wide screens).

## Messages

| What | Where | Example |
|---|---|---|
| A field's value is wrong | Under the field, `.help.error` | "Enter a SMILES string." |
| A step can't continue | Status callout; the next button is disabled | "The frame is too small. Drag the handles to the corners of the plot." |
| Something finished, or a one-off problem | Toast, a few seconds | "Copied to the clipboard." / "That isn't an image. Choose a PNG, JPEG or WebP file." |
| What the canvas is doing right now | Canvas chip, bottom center of the uncovered part | "Moving 2. Click or Enter drops it; Esc cancels." |

Write messages as what happened, then what to do. No "Error:", no exclamation marks, no blame.

## Checklist for a new feature

- [ ] It reuses a pattern above, or this file is updated with the new one.
- [ ] Floating over the canvas? `.glass`, the float gap and radius, pinned to a corner, placed in the uncovered part. Closable panels close with an × and leave a button in the same corner.
- [ ] Panels keep the order title → instructions → content → callouts → next button.
- [ ] New canvas gestures are listed in the controls card.
- [ ] Colors come from variables and work in light and dark.
- [ ] Wording is American English, sentence case, and says what to do.
- [ ] Checked at a wide and a narrow window, with the sidebar open, closed and resized.
