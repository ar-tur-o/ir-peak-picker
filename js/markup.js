// Markup: text, images and chemical structures placed over the plot.
//
// Items live in session.markup. Like peaks, they are positioned in plot coordinates,
// so they stay put on the spectrum when the calibration or margin changes:
//
//   { id, kind: 'text',      u, v, text, size, color }
//   { id, kind: 'image',     u, v, w, aspect, src, opacity }
//   { id, kind: 'structure', u, v, w, aspect, src, opacity, smiles }
//
//   u, v    the item's top-left corner (0–1 across the plot box, v up)
//   size    text height, as a share of the plot box's height
//   w       width, as a share of the plot box's width; aspect = height / width
//   src     the picture as a data URL (a structure's is an SVG drawn from its SMILES)
//
// The canvas and the image export both build their shapes with markupNode(), so the
// export looks the same as the screen.

import { Pyramid } from './pyramid.js';
import { plotToView } from './geometry.js';

const { Konva, SmilesDrawer } = window;

export const MARKUP_COLORS = [
  { id: 'ink', label: 'Black', value: '#1b1e23' },
  { id: 'red', label: 'Red', value: '#c92a2a' },
  { id: 'orange', label: 'Orange', value: '#d9480f' },
  { id: 'teal', label: 'Teal', value: '#0b7285' },
  { id: 'blue', label: 'Blue', value: '#1c5fd4' },
];

export const DEFAULT_TEXT = { text: 'Text', size: 0.045, color: MARKUP_COLORS[0].value };
export const DEFAULT_PICTURE_WIDTH = { image: 0.3, structure: 0.22 };

const TEXT_FONT = "'IBM Plex Sans', system-ui, sans-serif";

// ---------------------------------------------------------------------------
// Pictures: loaded once and shared, since every redraw builds new shapes.

const pictures = new Map(); // src -> { image, ready, loaded, pyramid }

/** The loaded <img> for a data URL, or null while it loads (`onLoad` is called when it has). */
export function pictureFor(src, onLoad) {
  let entry = pictures.get(src);
  if (!entry) {
    const image = new Image();
    const ready = new Promise((resolve) => {
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
    });
    image.src = src;
    entry = { image, ready, loaded: false };
    ready.then((loaded) => { entry.loaded = true; if (loaded) entry.pyramid = new Pyramid(loaded); });
    pictures.set(src, entry);
  }
  if (!entry.loaded && onLoad) entry.ready.then(onLoad);
  return entry.loaded ? entry.image : null;
}

/** What to draw for a picture shown `pixels` device pixels wide: a downscaled copy if that is enough. */
function pictureAt(src, pixels, onLoad) {
  const image = pictureFor(src, onLoad);
  return image && pixels ? pictures.get(src).pyramid?.forWidth(pixels) ?? image : image;
}

/** Wait until every item's picture has loaded (for the export). */
export const picturesReady = (items) =>
  Promise.all(items.filter((item) => item.src).map((item) => (pictureFor(item.src), pictures.get(item.src).ready)));

// ---------------------------------------------------------------------------
// Shapes

/**
 * The Konva shape for one item, in view pixels (the straightened plot's pixels).
 * A picture that hasn't loaded yet is a placeholder box; `onLoad` is called once it has.
 * `detail` is device pixels per view pixel: pictures are drawn from a copy with about that
 * many pixels. Without it (the image export) the full picture is used.
 */
export function markupNode(item, layout, { onLoad, opacity = 1, detail = 0 } = {}) {
  const { x, y } = plotToView(layout, item.u, item.v);
  const { plot } = layout;

  if (item.kind === 'text') {
    return new Konva.Text({
      x, y,
      text: item.text || ' ',
      fontSize: item.size * plot.h,
      fontFamily: TEXT_FONT,
      lineHeight: 1.2,
      fill: item.color,
      opacity,
    });
  }

  const width = item.w * plot.w;
  const height = width * item.aspect;
  const image = pictureAt(item.src, width * detail, onLoad);
  if (!image) {
    return new Konva.Rect({ x, y, width, height, stroke: '#adb5bd', dash: [6, 4], strokeScaleEnabled: false, opacity });
  }
  return new Konva.Image({ x, y, width, height, image, opacity: (item.opacity ?? 1) * opacity });
}

// ---------------------------------------------------------------------------
// Adding pictures

/** Read an image file, shrinking big photos so saved sessions stay small. */
export async function pictureFromFile(file, maxSide = 1600) {
  const src = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
  const image = await loadDetached(src);
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale === 1) return { src, aspect: height / width };

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return { src: canvas.toDataURL(type, 0.9), aspect: height / width };
}

/**
 * Draw a structure from SMILES (e.g. caffeine, CN1C=NC2=C1C(=O)N(C(=O)N2C)C) as an SVG.
 * Rejects with a readable message if the SMILES can't be read.
 */
export function pictureFromSmiles(smiles) {
  return new Promise((resolve, reject) => {
    const text = smiles.trim();
    if (!text) return reject(new Error('Enter a SMILES string.'));
    if (!SmilesDrawer) return reject(new Error('The structure drawing library did not load.'));
    SmilesDrawer.parse(text, (tree) => {
      try {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        new SmilesDrawer.SvgDrawer({ width: 400, height: 400, padding: 12 }).draw(tree, svg, 'light', null, false);
        const [boxX, boxY, boxWidth, boxHeight] = svg.getAttribute('viewBox').split(/\s+/).map(Number);
        // A white backing, so the drawing stays readable over the spectrum's lines.
        const backing = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        Object.entries({ x: boxX, y: boxY, width: boxWidth, height: boxHeight, fill: '#ffffff' }).forEach(([key, value]) => backing.setAttribute(key, value));
        svg.insertBefore(backing, svg.firstChild);
        // Give the SVG a size of its own, so it draws sharply when used as an image.
        const scale = 400 / Math.max(boxWidth, boxHeight);
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.setAttribute('width', Math.round(boxWidth * scale));
        svg.setAttribute('height', Math.round(boxHeight * scale));
        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
        resolve({ src, aspect: boxHeight / boxWidth });
      } catch (error) {
        reject(new Error(`Couldn't draw that structure (${error.message}).`));
      }
    }, (error) => reject(new Error(`Not valid SMILES: ${String(error.message ?? error).replace(/^\w*Error:\s*/, '')}`)));
  });
}

function loadDetached(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('That file could not be read as an image.'));
    image.src = src;
  });
}
