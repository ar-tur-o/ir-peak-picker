// Markup defaults: text, images and chemical structures placed over the plot.
// Items are positioned in plot coordinates (see types.ts), so they stay put on the spectrum
// when the calibration or margin changes.

import type { MarkupItem, PlotLayout, UV } from './types';

export const MARKUP_COLORS = [
  { id: 'ink', label: 'Black', value: '#1b1e23' },
  { id: 'red', label: 'Red', value: '#c92a2a' },
  { id: 'orange', label: 'Orange', value: '#d9480f' },
  { id: 'teal', label: 'Teal', value: '#0b7285' },
  { id: 'blue', label: 'Blue', value: '#1c5fd4' },
] as const;

export const DEFAULT_TEXT = { text: 'Text', size: 0.045, color: MARKUP_COLORS[0].value };
/** A new picture's width, as a share of the plot's width. */
export const DEFAULT_PICTURE_WIDTH = { image: 0.3, structure: 0.22 } as const;
/** A structure's backing, so it stays readable over the spectrum's lines; colour and opacity can be changed. */
export const DEFAULT_STRUCTURE_BACKGROUND = { background: '#ffffff', backgroundOpacity: 1 };

/** The name of an item in the layers list. */
export function markupName(item: MarkupItem): string {
  if (item.kind === 'text') return item.text?.split('\n')[0] || '(empty text)';
  if (item.kind === 'image') return 'Image';
  return `Structure: ${item.smiles}`;
}

/** Where a picture of this width and aspect goes so that it is centred on `centre`. */
export function centredPicture(centre: UV, w: number, aspect: number, layout: PlotLayout): UV {
  const { plot } = layout;
  const h = (w * plot.w * aspect) / plot.h; // its height, as a share of the plot's height
  return { u: centre.u - w / 2, v: centre.v + h / 2 };
}

/** An image's crop removed, keeping the picture where it was: the fields to assign. */
export function uncropped(item: { u: number; v: number; w: number; aspect: number; crop?: { x: number; y: number; w: number; h: number } }, layout: PlotLayout) {
  const crop = item.crop;
  if (!crop) return null;
  const { plot } = layout;
  const fullW = item.w / crop.w;                        // share of the plot's width
  const fullAspect = (item.aspect * crop.w) / crop.h;
  const fullH = (fullW * plot.w * fullAspect) / plot.h; // share of the plot's height
  return { u: item.u - crop.x * fullW, v: item.v + crop.y * fullH, w: fullW, aspect: fullAspect };
}
