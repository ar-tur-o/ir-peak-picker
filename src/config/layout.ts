// Layout constants: the one place they are defined.
//
// The canvas code uses them directly; the stylesheet gets them as CSS variables
// (applyLayoutVariables, called once at start-up), so a card in CSS and a fit in the
// canvas can't disagree about how much room a ruler or the toolbar takes.

export const LAYOUT = {
  /** Space between a floating card and the canvas edge, and between cards. */
  floatGap: 8,
  floatRadius: 8,
  /** Rulers along the top and left of the canvas (Baseline, Peaks, Markup). */
  ruler: { top: 24, left: 48 },
  /** The toolbar floating top left: 40px tall plus the gap below it. Fitting keeps the plot below it. */
  toolbarRoom: 48,
  /** Free space kept around the plot when it is fitted to the view. */
  fitPadding: 16,
  /** At this width and below, the sidebar is a sheet along the bottom instead of a card on the right. */
  narrowMaxWidth: 760,
  sidebar: { defaultWidth: 460, minWidth: 260, maxShare: 0.6 },
  /** Narrow windows: the sidebar sheet's height, as a share of the work area. */
  sheet: { heightShare: 0.5 },
  /** The magnifier: its size in CSS pixels, and how much it enlarges. */
  loupe: { size: 168, zoom: 4 },
} as const;

/** The query that matches narrow (stacked) windows. */
export const NARROW_QUERY = `(max-width: ${LAYOUT.narrowMaxWidth}px)`;

/** Hand the constants to the stylesheet as CSS variables on <html>. */
export function applyLayoutVariables(root: HTMLElement = document.documentElement) {
  const px = (value: number) => `${value}px`;
  const variables: Record<string, string> = {
    '--float-gap': px(LAYOUT.floatGap),
    '--float-radius': px(LAYOUT.floatRadius),
    '--ruler-top': px(LAYOUT.ruler.top),
    '--ruler-left': px(LAYOUT.ruler.left),
    '--loupe-size': px(LAYOUT.loupe.size),
    '--sheet-share': String(LAYOUT.sheet.heightShare),
  };
  for (const [name, value] of Object.entries(variables)) root.style.setProperty(name, value);
}
