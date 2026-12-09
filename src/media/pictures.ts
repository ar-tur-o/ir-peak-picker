// Pictures for markup: loading them once and sharing them, and making them from a file or from SMILES.

import SmilesDrawer from 'smiles-drawer';
import { Pyramid } from './pyramid';
import { loadImage, readAsDataUrl } from './files';

interface Entry {
  image: HTMLImageElement;
  ready: Promise<HTMLImageElement | null>;
  loaded: boolean;
  pyramid?: Pyramid;
}

// Every redraw builds new shapes, so the decoded pictures are kept here, by data URL.
const pictures = new Map<string, Entry>();

function entryFor(src: string): Entry {
  let entry = pictures.get(src);
  if (!entry) {
    const image = new Image();
    const ready = new Promise<HTMLImageElement | null>((resolve) => {
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
    });
    image.src = src;
    const created: Entry = { image, ready, loaded: false };
    ready.then((loaded) => { created.loaded = true; if (loaded) created.pyramid = new Pyramid(loaded); });
    pictures.set(src, created);
    entry = created;
  }
  return entry;
}

/** The loaded <img> for a data URL, or null while it loads (`onLoad` is called when it has). */
export function pictureFor(src: string, onLoad?: () => void): HTMLImageElement | null {
  const entry = entryFor(src);
  if (!entry.loaded && onLoad) entry.ready.then(onLoad);
  return entry.loaded ? entry.image : null;
}

/** What to draw for a picture shown `pixels` device pixels wide: a downscaled copy if that is enough. */
export function pictureAt(src: string, pixels: number, onLoad?: () => void): CanvasImageSource | null {
  const image = pictureFor(src, onLoad);
  return image && pixels ? entryFor(src).pyramid?.forWidth(pixels) ?? image : image;
}

/** Wait until every picture has loaded (for the export). */
export const picturesReady = (sources: readonly string[]) => Promise.all(sources.map((src) => entryFor(src).ready));

export interface NewPicture { src: string; aspect: number }

/** Read an image file, shrinking big photos so saved sessions stay small. */
export async function pictureFromFile(file: File, maxSide = 1600): Promise<NewPicture> {
  const src = await readAsDataUrl(file);
  const image = await loadImage(src);
  const { naturalWidth: width, naturalHeight: height } = image;
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale === 1) return { src, aspect: height / width };

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
  return { src: canvas.toDataURL(type, 0.9), aspect: height / width };
}

/**
 * Draw a structure from SMILES (e.g. caffeine, CN1C=NC2=C1C(=O)N(C(=O)N2C)C) as an SVG.
 * Rejects with a readable message if the SMILES can't be read.
 */
export function pictureFromSmiles(smiles: string): Promise<NewPicture> {
  return new Promise((resolve, reject) => {
    const text = smiles.trim();
    if (!text) return reject(new Error('Enter a SMILES string.'));
    SmilesDrawer.parse(text, (tree) => {
      try {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        new SmilesDrawer.SvgDrawer({ width: 400, height: 400, padding: 12 }).draw(tree, svg, 'light', null, false);
        const [, , boxWidth, boxHeight] = (svg.getAttribute('viewBox') ?? '').split(/\s+/).map(Number);
        // Transparent: the item's background colour is drawn behind it (see markupNode).
        // Give the SVG a size of its own, so it draws sharply when used as an image.
        const scale = 400 / Math.max(boxWidth, boxHeight);
        svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        svg.setAttribute('width', String(Math.round(boxWidth * scale)));
        svg.setAttribute('height', String(Math.round(boxHeight * scale)));
        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
        resolve({ src, aspect: boxHeight / boxWidth });
      } catch (error) {
        reject(new Error(`Couldn't draw that structure (${(error as Error).message}).`));
      }
    }, (error) => reject(new Error(`Not valid SMILES: ${String((error as Error)?.message ?? error).replace(/^\w*Error:\s*/, '')}`)));
  });
}
