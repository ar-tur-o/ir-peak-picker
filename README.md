# IR Peak Picker

> **AI-generated project.** The code and this README were written with AI (Claude, by Anthropic). Check results against the original spectrum before relying on them.

A browser app for reading peaks off a scanned or photographed IR spectrum. You mark the plot frame and calibrate the axes, then click peaks. The app works out their wavenumber and transmittance and exports the list.

Everything runs in the browser. Images and data are not uploaded anywhere.

**Use it online:** https://ar-tur-o.github.io/ir-peak-picker/ (published from `main` after every check passes).

## Workflow

1. **Import:** drop, choose or paste an image. A built-in sample spectrum is available for trying the app.
2. **Frame:** drag four handles onto the corners of the plot box. A perspective transform straightens skewed, rotated or photographed plots.
3. **X axis / Y axis:** choose the axis scale (linear, logarithmic, or piecewise linear for spectra whose scale changes at 2000 cm⁻¹), then drag the tick lines onto labeled ticks and type their values. By default no scale is preselected, so each axis is set explicitly; a default scale per axis can be chosen in Settings. For linear and log axes, a third check tick flags a wrongly chosen scale (this can be turned off in Settings).
4. **Baseline:** place anchor points along the spectrum's baseline.
5. **Peaks:** double-click to add a peak; select, move or delete it. Describe each peak by intensity (s/m/w), width (broad/medium/sharp) and notes (shoulder, split). Several peaks can be edited at once. Double-click a peak to see possible assignments from reference tables (e.g. C=O stretch, aliphatic ketone), each with the sources that list it, and pick one or several: the first picked is the main one.
   Optionally, type the compound you expect as SMILES above the list (e.g. caffeine, `CN1C=NC2=C1C(=O)N(C(=O)N2C)C`). It is drawn, the suggestions mark the groups it contains (they stay ranked by fit to the peak, so the structure doesn't steer the choice), and a structure check lists its strong bands above 1500 cm⁻¹ that no peak accounts for, and peaks above 1500 cm⁻¹ that nothing in it explains. Hovering a suggestion, an assignment or a hint highlights its group in the drawing. The groups are found with [RDKit](https://www.rdkit.org), loaded the first time a structure is typed (about 2.5 MB).
6. **Markup:** add notes to the plot: text, pictures (choose a file or paste one), and chemical structures typed as [SMILES](https://en.wikipedia.org/wiki/Simplified_molecular-input_line-entry_system) (e.g. `CC(=O)c1ccccc1`), drawn with SmilesDrawer. Items can be moved, resized and recolored; a structure's background color and opacity can be set, and images can be cropped. The sidebar lists the items as layers, top first: drag a row to reorder them. A text item left empty removes itself. Markup is shown faintly while picking peaks (can be turned off in Settings).
7. **Export:** CSV, an aligned Markdown table, a report line such as `IR (cm⁻¹): 3340 (m, br), 1715 (s)`, or an image (PNG) of the straightened plot. For CSV and Markdown, each column can be switched on or off, including the baseline value under each peak, the assignments and (off by default) their sources; a References box below the preview lists the sources behind the assignments, ready to cite. For the image, peak markers, peak labels (wavenumber, or wavenumber and assignment), the baseline and the markup can each be switched on or off, at 1×, 2× or 3× resolution; the preview shows and hides each one instantly.

Rulers, cursor guides, undo/redo for each step and autosave (in the browser) are included. The theme (Device, Light or Dark), units, decimals, intensity thresholds and display options are set in Settings.

## Controls

Designed to work on a laptop trackpad as well as with a mouse. The canvas shows a card listing the controls for the current step; close it with its × and open it again with the **Controls** button in the bottom-left corner, or press `?` (it starts hidden on narrow screens).

| Action | Control |
|---|---|
| Pan | Scroll / two-finger scroll, Space+drag, or middle-drag |
| Zoom | Pinch, Ctrl+scroll, `+` / `−`, or the toolbar |
| Recenter (fit the plot to the view) | `0` or the toolbar |
| Add a peak, baseline anchor or text note | Double-click on empty space; in Markup, `T` also adds text at the pointer |
| Edit a markup item | Double-click it; drag a corner of the selected item to resize it |
| Crop an image | Double-click it (or Crop in the sidebar), drag the handles or the picture; Enter, Esc, a double-click or a click outside finishes |
| Highlight a group in the expected compound | Hover a suggestion, a peak's assignment or a structure-check hint |
| Suggest assignments | Double-click a peak, or use the Assignment column in the list (+ or the current assignment); click a suggestion to add it, click it again to remove it; "make main" puts it first |
| Select | Click; Shift/Ctrl+click or drag a box for more. In the list, Ctrl+click adds a row and Shift+click selects a range |
| Move the selection | Drag it, or press `G` and move the pointer: click or Enter drops, Esc cancels |
| Nudge | Arrow keys move the selection, the active tick (←/→ on the X axis, ↑/↓ on the Y axis) or the last-dragged frame corner by 4 screen pixels; hold an arrow to speed up |
| Fine control | Hold Shift: dragging, `G` and the arrow keys move at a quarter of the speed. The cursor moves as usual and the point follows at a quarter of its speed, so the two drift apart while Shift is held. Note that Shift means *slower* here, unlike many design tools |
| Delete | Delete or Backspace |
| Undo / redo | Ctrl+Z / Ctrl+Shift+Z, or the toolbar |
| Show / hide the sidebar | Ctrl+\\, the × in its corner, or the sidebar button top right |
| Show / hide the controls card | `?`, the × on the card, or Controls (bottom left) |

## Interface conventions

The canvas fills the window; the sidebar, toolbar, controls card and menus float over it as frosted cards (on Export the sidebar sits beside the preview instead). Layout, panel structure, buttons, wording and messages follow [docs/DESIGN.md](docs/DESIGN.md).

## How values are calculated

- **Frame:** a homography (3×3 projective matrix) maps the unit square onto the four marked corners. Peaks are stored as plot coordinates (0–1 on each axis), so changing the calibration updates every value.
- **Axes:** linear and log scales are set by the two outer ticks. The middle check tick isn't used in the fit: its distance from where the chosen scale puts it, as a percentage of the axis length, is reported, with a warning above 1.5%. Piecewise linear uses three ticks, with the middle one as the break point.
- **Intensity:** absorbance above the baseline, `A = log10(T_baseline / T_peak)`, relative to the strongest peak. Strong is ≥ 50% and weak < 20% by default; both thresholds are adjustable.

## Running it

The app is built with [Vite](https://vite.dev) and written in TypeScript. It needs Node.js 22 or later.

```bash
npm install
npm run dev        # a development server with hot reload
npm run build      # typecheck, then build the static site into dist/
npm run preview    # serve dist/ at http://localhost:4173
```

The built site in `dist/` is self-contained: every library and font is bundled, so it works offline and from any static host (paths are relative).

### Checks

```bash
npm run check      # typecheck, lint and unit tests
npm run test:e2e   # end-to-end tests in Chromium, against the production build (build first)
```

The unit tests (Vitest, `tests/unit`) cover the calculations: geometry, axis fitting, baseline and intensity, peak rows, the text exports, assignments, the SMARTS patterns on known molecules and the structure check, and loading settings and work saved by older versions. The end-to-end tests (Playwright, `tests/e2e`) drive the real app through each step: framing, calibration, peaks, markup, export, layout, keyboard and undo. GitHub Actions runs all of them on every push and pull request.

## Code layout

How the code is organized, and the rules for state, are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). In short:

| Folder | Purpose |
|---|---|
| `src/config` | Layout constants, the table of steps and the structure check's threshold: one place for each |
| `src/data` | Reference data: the assignment catalogue and one file per source (see its README) |
| `src/domain` | Pure calculations: geometry, axes, baseline, peaks, exports, assignments. No DOM, no Vue |
| `src/media` | Images and files: loading, straightening, picture pyramids, SMILES drawings, the sample, and RDKit (finding groups in a structure) |
| `src/render` | Konva drawing shared by the canvas and the PNG export |
| `src/state` | The app's state and the only functions that change it: session, settings, UI, undo, saving |
| `src/canvas` | The interactive canvas: camera, scene, input gestures, rulers, magnifier |
| `src/ui` | Vue components, sidebar panels and composables |
| `src/styles` | The stylesheet, split by area |
| `docs/DESIGN.md` | Design guide: layout, panels, buttons, wording |

Libraries: [Vue 3](https://vuejs.org), [Konva](https://konvajs.org), [d3-array and d3-scale](https://d3js.org), [localForage](https://localforage.github.io/localForage/), [SmilesDrawer](https://github.com/reymond-group/smilesDrawer) (MIT), [RDKit.js](https://github.com/rdkit/rdkit-js) (BSD-3-Clause), and the [IBM Plex](https://github.com/IBM/plex) fonts (OFL), bundled through Fontsource. The site icon is adapted from [Lucide](https://lucide.dev)'s `chart-bell-curve` (ISC, see `public/LICENSE-lucide.txt`).

## Limitations

- Accuracy depends on the scan's resolution and on how carefully the frame, ticks and peaks are placed. Peaks are placed by hand; there is no automatic peak detection.
- Peak width and notes are entered by hand; only intensity is calculated.
- Suggested assignments are a lookup of typical ranges, not an identification. Ranges overlap, especially below 1500 cm⁻¹, so check a suggestion against the rest of the spectrum. The reference data comes from two textbook tables (LibreTexts and OpenStax); an entry is suggested if either places the peak in its range. Entries that fit the peak's intensity and width come first; among those, entries both sources agree on rank higher.
- The structure check is a hint, not a verdict. It covers strong bands above 1500 cm⁻¹ only, where bands are distinctive; below that, too many overlap. It knows only the groups in the reference data, each found by a SMARTS pattern, so a group the data lacks is neither expected nor checked. Alternatives the structure can't tell apart (an acid's free and dimer C=O) count as one: a peak in any of their ranges satisfies them.
- Structures come only from SMILES; there is no drawing editor or name lookup. Pictures are stored with the spectrum in the browser, so very large ones use storage.
- Saved work lives in one browser. It does not sync between devices.
- Touch screens are not supported.

## License

[MIT](LICENSE), except the reference data in `src/data/assignments/`.

`src/data/assignments/` holds IR absorption data adapted from two sources, both licensed [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/):

- the [Infrared Spectroscopy Absorption Table](https://chem.libretexts.org/Ancillary_Materials/Reference/Reference_Tables/Spectroscopic_Reference_Tables/Infrared_Spectroscopy_Absorption_Table) (LibreTexts Chemistry);
- John McMurry, [*Organic Chemistry*](https://openstax.org/details/books/organic-chemistry) (OpenStax, 2023), Tables 12.1, 19.2 and 21.3 and Section 15.7. Access for free at https://openstax.org/books/organic-chemistry/pages/1-why-this-chapter.

That folder is under the same license: it may not be used commercially, and adaptations of it must be shared under CC BY-NC-SA 4.0. The changes made are described in each source file's `source.changes`. To use the rest of the app commercially, remove or replace that folder.
