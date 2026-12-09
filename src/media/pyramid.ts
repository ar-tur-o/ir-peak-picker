// Downscaled copies of a picture (an "image pyramid", or mipmaps).
//
// Drawing a big image small makes the browser shrink every pixel of it on every frame,
// and an SVG (a structure drawing) may be re-rendered from its vectors each time. A
// pyramid keeps copies at half, a quarter, ... of the full size, made once when first
// needed, and hands out the smallest copy that still has enough pixels for the size the
// picture is shown at.

const VECTOR_SIDE = 2048; // an SVG is rendered once at this size; larger views use the SVG itself
const SMALLEST_SIDE = 32;

type Source = HTMLImageElement | HTMLCanvasElement;

const isVector = (source: Source) => source instanceof HTMLImageElement && source.src.startsWith('data:image/svg');

export class Pyramid {
  private readonly width: number;
  private readonly height: number;
  private readonly vector: boolean;
  private readonly levels: Source[] = [];

  /** `source` is a loaded <img> or a canvas. */
  constructor(private readonly source: Source) {
    this.width = (source as HTMLImageElement).naturalWidth || source.width;
    this.height = (source as HTMLImageElement).naturalHeight || source.height;
    this.vector = isVector(source);
  }

  /** Level 0 is full size (for an SVG, a bitmap of it); each further level is half the last. */
  private level(index: number): Source {
    while (this.levels.length <= index) {
      const n = this.levels.length;
      if (n === 0) {
        if (!this.vector) this.levels.push(this.source);
        else {
          const scale = VECTOR_SIDE / Math.max(this.width, this.height);
          this.levels.push(drawnAt(this.source, Math.round(this.width * scale), Math.round(this.height * scale)));
        }
        continue;
      }
      const above = this.levels[n - 1];
      if (Math.max(above.width, above.height) / 2 < SMALLEST_SIDE) return above;
      this.levels.push(drawnAt(above, Math.max(1, Math.round(above.width / 2)), Math.max(1, Math.round(above.height / 2))));
    }
    return this.levels[index];
  }

  /** The copy to draw when the picture covers `pixels` device pixels across. */
  forWidth(pixels: number): Source {
    if (!(pixels > 0)) return this.source;
    if (this.vector && pixels > this.level(0).width) return this.source; // zoomed right in: keep the vectors sharp
    let index = 0;
    for (;;) {
      const next = this.level(index + 1);
      if (next === this.level(index) || next.width < pixels) return this.level(index);
      index += 1;
    }
  }
}

function drawnAt(source: Source, width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d')!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, width, height);
  return canvas;
}
