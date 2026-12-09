// The shapes of the data the app works on. See docs/ARCHITECTURE.md for the coordinate systems.

/** A point in pixels: of the scan (image) or of the straightened plot (view). */
export interface XY { x: number; y: number }
/** A point in plot coordinates: u = 0..1 left to right across the plot frame, v = 0..1 bottom to top. */
export interface UV { u: number; v: number }

export type CornerKey = 'tl' | 'tr' | 'br' | 'bl';
export const CORNER_KEYS: readonly CornerKey[] = ['tl', 'tr', 'br', 'bl'];
/** The plot frame's corners on the scan, in image pixels. */
export type Corners = Record<CornerKey, XY>;

export type AxisId = 'x' | 'y';
export type ScaleId = 'linear' | 'log' | 'piecewise';
export type XUnitId = 'cm-1' | 'um';
export type YUnitId = 'pctT' | 'T' | 'A';

/** A calibration tick: where it is along the axis (0..1 across the frame) and the value printed there. */
export interface Tick {
  pos: number;
  /** null until typed; '' when a number field is emptied. */
  value: number | null | '';
}

export interface AxisCalibration<Unit extends string = string> {
  unit: Unit;
  /** null until the user picks one: no axis is calibrated on a scale nobody chose. */
  scale: ScaleId | null;
  ticks: [Tick, Tick, Tick];
}

/** The straightened plot: its size, and where the plot frame sits inside it (view pixels). */
export interface PlotLayout {
  width: number;
  height: number;
  plot: { x: number; y: number; w: number; h: number };
}

export type IntensityId = 's' | 'm' | 'w';
export type WidthId = 'broad' | 'medium' | 'sharp';

export interface Peak extends UV {
  id: number;
  intensity: IntensityId | null;
  width: WidthId | null;
  shoulder: boolean;
  split: boolean;
  /** Catalogue entry ids (src/data/assignments/entries.json), the most likely first. */
  assignments: string[];
}

export interface Anchor extends UV { id: number }

/** A crop of a picture, as fractions of the whole picture. */
export interface Crop { x: number; y: number; w: number; h: number }

interface MarkupBase extends UV {
  id: number;
}

/** Text over the plot. (u, v) is its top-left corner; size is its height as a share of the plot's height. */
export interface TextItem extends MarkupBase {
  kind: 'text';
  text: string;
  size: number;
  color: string;
}

/** A picture over the plot. w is its width as a share of the plot's width; aspect = height / width. */
export interface PictureBase extends MarkupBase {
  w: number;
  aspect: number;
  /** The picture as a data URL. */
  src: string;
  opacity: number;
  crop?: Crop;
}

export interface ImageItem extends PictureBase { kind: 'image' }

/** A chemical structure, drawn from SMILES, on a background that keeps it readable over the spectrum. */
export interface StructureItem extends PictureBase {
  kind: 'structure';
  smiles: string;
  background: string;
  backgroundOpacity: number;
}

export type MarkupItem = TextItem | ImageItem | StructureItem;
export type PictureItem = ImageItem | StructureItem;

/** Anything the canvas can select and move: a peak, a baseline anchor or a markup item. */
export type Item = Peak | Anchor | MarkupItem;

/** An item before it has an id. Distributes over unions, unlike a plain Omit. */
export type Unsaved<T> = T extends unknown ? Omit<T, 'id'> : never;
