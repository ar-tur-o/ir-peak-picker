// Adding and changing markup from the sidebar (and from a pasted picture).

import { centredPicture, DEFAULT_PICTURE_WIDTH, DEFAULT_STRUCTURE_BACKGROUND, uncropped } from '../../domain/markup';
import type { ImageItem, PictureItem, StructureItem } from '../../domain/types';
import { isImageFile } from '../../media/files';
import { pictureFromFile, pictureFromSmiles, type NewPicture } from '../../media/pictures';
import { commit } from '../../state/history';
import { addItemAt, addMarkup } from '../../state/items';
import { plotImage } from '../../state/scan';
import { session } from '../../state/session';
import { stopCropping, toast, ui } from '../../state/ui';
import { editMarkup, startCrop, viewCentrePlot } from '../workspace';

/** Add text in the middle of the view (double-click or T add it at the pointer instead). */
export function addText() {
  const added = addItemAt(viewCentrePlot());
  if (added) editMarkup(added.id);
}

/** Put a picture in the middle of the view, at its default width, and select it. */
function placePicture(fields: Omit<ImageItem, 'id' | 'u' | 'v' | 'w'> | Omit<StructureItem, 'id' | 'u' | 'v' | 'w'>) {
  const layout = plotImage.value?.layout;
  if (!layout) return;
  const w = DEFAULT_PICTURE_WIDTH[fields.kind];
  addMarkup({ ...fields, w, ...centredPicture(viewCentrePlot(), w, fields.aspect, layout) });
}

export async function addPicture(file: File | null | undefined) {
  if (!isImageFile(file)) return toast("That isn't an image. Choose a PNG, JPEG or WebP file.");
  try {
    placePicture({ kind: 'image', opacity: 1, ...(await pictureFromFile(file)) });
  } catch (error) {
    toast((error as Error).message);
  }
}

/** Add a structure from SMILES. Rejects with a readable message if it can't be drawn. */
export async function addStructure(smiles: string) {
  const picture = await pictureFromSmiles(smiles);
  placePicture({ kind: 'structure', smiles: smiles.trim(), opacity: 1, ...DEFAULT_STRUCTURE_BACKGROUND, ...picture });
}

/** Redraw a structure from edited SMILES; a bad edit keeps the old drawing (and rejects). */
export async function updateStructure(item: StructureItem, smiles: string) {
  if (smiles.trim() === item.smiles) return;
  const picture: NewPicture = await pictureFromSmiles(smiles);
  Object.assign(item, picture, { smiles: smiles.trim() });
}

/** Show the whole picture again, keeping it where it was. */
export function resetCrop(item: PictureItem) {
  const layout = plotImage.value?.layout;
  const fields = layout && uncropped(item, layout);
  if (!fields) return;
  Object.assign(item, fields);
  delete item.crop;
  commit('markup');
}

export function toggleCrop(id: number) {
  if (ui.cropping === id) stopCropping();
  else startCrop(id);
}

/** Move a layer: `id` goes before or after `over` in the list as shown (top layer first). */
export function reorderLayer(id: number, over: number, after: boolean) {
  if (id === over) return;
  const shown = [...session.markup].reverse().filter((item) => item.id !== id);
  const moved = session.markup.find((item) => item.id === id);
  if (!moved) return;
  shown.splice(shown.findIndex((item) => item.id === over) + (after ? 1 : 0), 0, moved);
  session.markup = shown.reverse();
  commit('markup');
}

/** Structures saved before their background was adjustable had a white one drawn in; redraw them. */
export async function upgradeStructures() {
  for (const item of session.markup) {
    if (item.kind !== 'structure' || item.background !== undefined) continue;
    try {
      Object.assign(item, await pictureFromSmiles(item.smiles), DEFAULT_STRUCTURE_BACKGROUND);
    } catch {
      Object.assign(item, DEFAULT_STRUCTURE_BACKGROUND);
    }
  }
}
