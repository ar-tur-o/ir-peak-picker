// Colours of what is drawn over the plot, on screen and in the exported image.
// These stay the same in light and dark themes: they sit on the scan, which is always light.

export const PLOT_COLORS = {
  frame: '#0b7285',
  tick: '#0b7285',
  baseline: '#0b7285',
  active: '#e8590c',
  point: '#e8590c',
  label: '#7a2b04',
  halo: 'rgba(255,255,255,0.85)',
  selectedFill: 'rgba(232,89,12,0.25)',
  boxFill: 'rgba(11,114,133,0.08)',
} as const;

export const MONO_FONT = 'IBM Plex Mono, ui-monospace, monospace';
export const SANS_FONT = "'IBM Plex Sans', system-ui, sans-serif";

/** '#rrggbb' and an opacity (0-1) as a CSS rgba() colour. */
export function rgba(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`;
}
