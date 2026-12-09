// Bringing a scan in: a chosen or dropped file, a pasted picture, or the sample.

import { isImageFile, readAsDataUrl } from '../../media/files';
import { makeSampleSpectrum } from '../../media/sample';
import { openImage } from '../../state/scan';
import { session } from '../../state/session';
import { toast } from '../../state/ui';
import { addPicture } from './markup';

export async function openFile(file: File | null | undefined) {
  if (!file) return;
  if (!isImageFile(file)) return toast("That isn't an image. Choose a PNG, JPEG or WebP file.");
  await openImage({ dataUrl: await readAsDataUrl(file), name: file.name.replace(/\.[^.]+$/, '') });
}

export const openSample = () => openImage(makeSampleSpectrum());

/** A pasted picture: in Markup it is added to the plot; anywhere else it replaces the scan. */
export function listenForPaste() {
  const onPaste = (event: ClipboardEvent) => {
    const file = [...(event.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    if (session.step === 'markup') addPicture(file);
    else openFile(file);
  };
  window.addEventListener('paste', onPaste);
  return () => window.removeEventListener('paste', onPaste);
}
