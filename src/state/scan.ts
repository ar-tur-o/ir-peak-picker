// The scan being worked on, as an image, and the straightened plot made from it.

import { computed, shallowRef } from 'vue';
import { rectifiedLayout } from '../domain/geometry';
import type { PlotLayout } from '../domain/types';
import { loadImage } from '../media/files';
import { rectifyImage } from '../media/rectify';
import type { LoadedImage } from '../media/sample';
import { resetHistories } from './history';
import { goTo } from './navigation';
import { newSession, replaceSession, session } from './session';
import { settings } from './settings';
import { forgetImage, setBusy, toast } from './ui';

const source = shallowRef<HTMLImageElement | null>(null);

/** The scan as loaded, or null. */
export const scanImage = computed(() => source.value);

export interface PlotImage {
  /** Changes whenever the image does. */
  key: string;
  layout: PlotLayout;
  canvas: HTMLCanvasElement;
}

/**
 * The straightened plot. Worked out when first needed after the frame or margin changes:
 * not while a corner is being dragged in the Frame step, where nothing reads it.
 */
export const plotImage = computed<PlotImage | null>(() => {
  const image = source.value;
  const corners = session.corners;
  if (!image || !corners || !session.image) return null;
  const margin = settings.marginPercent / 100;
  const layout = rectifiedLayout(corners, margin);
  return {
    key: JSON.stringify([corners, settings.marginPercent, session.image.dataUrl.length]),
    layout,
    canvas: rectifyImage(image, corners, layout),
  };
});

/** Start again with a new image: the frame starts 12% in from each edge. */
export async function openImage({ dataUrl, name }: LoadedImage) {
  setBusy('Loading image…');
  try {
    const image = await loadImage(dataUrl);
    const width = image.naturalWidth;
    const height = image.naturalHeight;
    replaceSession({
      ...newSession(settings),
      image: { dataUrl, width, height, name },
      corners: {
        tl: { x: width * 0.12, y: height * 0.12 },
        tr: { x: width * 0.88, y: height * 0.12 },
        br: { x: width * 0.88, y: height * 0.88 },
        bl: { x: width * 0.12, y: height * 0.88 },
      },
    });
    forgetImage();
    source.value = image;
    resetHistories();
    goTo('frame');
  } catch {
    toast("That file couldn't be read as an image. Try a PNG, JPEG or WebP.");
  } finally {
    setBusy('');
  }
}

/** After saved work is loaded: load its scan. Work whose scan can't be read is dropped. */
export async function reopenSavedImage() {
  if (!session.image) return;
  try {
    source.value = await loadImage(session.image.dataUrl);
  } catch {
    replaceSession(newSession(settings));
    forgetImage();
  }
}
