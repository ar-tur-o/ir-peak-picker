// The exported picture: the straightened plot with the chosen overlays, as a PNG.
//
// It is drawn off screen at the straightened image's own size (times `scale`), with
// the margin around the plot kept so the axis labels are included. Rulers, guides and
// selection outlines are never part of it. Each overlay is a layer of its own, so the
// preview can show and hide them without drawing anything again.

import { plotToView } from './geometry.js';
import { markupNode, picturesReady } from './markup.js';

const { Konva } = window;

const COLORS = { point: '#e8590c', label: '#7a2b04', baseline: '#0b7285', halo: 'rgba(255,255,255,0.9)' };

/** The picture's layers, bottom to top. 'plot' is the straightened image on white; the rest are transparent. */
export const IMAGE_LAYERS = ['plot', 'baseline', 'markup', 'markers', 'labels'];

/** Which layers the export options show. */
export const visibleLayers = (options) => IMAGE_LAYERS.filter((name) => ({
  plot: true, baseline: options.baseline, markup: options.markup, markers: options.markers, labels: options.labels !== 'none',
})[name]);

/**
 * Draw one layer onto a canvas of the straightened image's size times `scale`.
 * @param {string} name                      one of IMAGE_LAYERS
 * @param {object} input
 * @param {HTMLCanvasElement} input.image   the straightened plot
 * @param {object} input.layout              its layout (see geometry.js)
 * @param {object[]} input.peaks             { u, v, label } – label is the text to show, or ''
 * @param {object[]|null} input.baseline     anchors { u, v }
 * @param {object[]} input.markup            markup items
 * @param {number} input.margin              the plot margin, as a share of the plot (for the baseline's ends)
 * @param {number} scale
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function renderLayer(name, { image, layout, peaks, baseline, markup, margin }, scale) {
  if (name === 'markup') await picturesReady(markup);

  const container = document.createElement('div');
  const stage = new Konva.Stage({ container, width: layout.width, height: layout.height });
  const layer = new Konva.Layer({ listening: false });
  stage.add(layer);

  // Marker and label sizes follow the picture's size, so they look alike at any resolution.
  const unit = Math.max(layout.width, layout.height) / 1000;

  if (name === 'plot') {
    layer.add(new Konva.Rect({ width: layout.width, height: layout.height, fill: '#ffffff' }));
    layer.add(new Konva.Image({ image }));
  }

  if (name === 'baseline' && baseline?.length) {
    const sorted = [...baseline].sort((a, b) => a.u - b.u);
    const path = [{ u: -margin, v: sorted[0].v }, ...sorted, { u: 1 + margin, v: sorted.at(-1).v }]
      .flatMap(({ u, v }) => { const p = plotToView(layout, u, v); return [p.x, p.y]; });
    layer.add(new Konva.Line({ points: path, stroke: COLORS.baseline, strokeWidth: 1.5 * unit, dash: [6 * unit, 4 * unit], opacity: 0.8 }));
  }

  if (name === 'markup') {
    for (const item of markup) layer.add(markupNode(item, layout));
  }

  for (const peak of name === 'markers' || name === 'labels' ? peaks : []) {
    const { x, y } = plotToView(layout, peak.u, peak.v);
    if (name === 'markers') {
      layer.add(new Konva.Circle({ x, y, radius: 6 * unit, stroke: COLORS.point, strokeWidth: 1.5 * unit }));
      layer.add(new Konva.Circle({ x, y, radius: 1.3 * unit, fill: COLORS.point }));
    }
    if (name === 'labels' && peak.label) {
      // Placed clear of the marker, so turning markers on or off doesn't move the labels.
      const label = new Konva.Text({
        text: peak.label, x, y: y - 10 * unit,
        fontSize: 13 * unit, lineHeight: 1.15, align: 'center',
        fontFamily: "'IBM Plex Sans', system-ui, sans-serif",
        fill: COLORS.label, stroke: COLORS.halo, strokeWidth: 3 * unit, fillAfterStrokeEnabled: true,
      });
      label.offsetX(label.width() / 2);
      label.offsetY(label.height());
      layer.add(label);
    }
  }

  layer.draw();
  const canvas = stage.toCanvas({ pixelRatio: scale });
  stage.destroy();
  return canvas;
}

/** The finished PNG: the layers `options` shows, stacked, at `options.scale`. */
export async function renderPlotImage(input, options) {
  const layers = await Promise.all(visibleLayers(options).map((name) => renderLayer(name, input, options.scale)));
  const [bottom, ...rest] = layers;
  const context = bottom.getContext('2d');
  context.setTransform(1, 0, 0, 1, 0, 0); // Konva leaves its pixel-ratio scale on the context
  for (const layer of rest) context.drawImage(layer, 0, 0);
  return new Promise((resolve, reject) => bottom.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The image could not be made.'))), 'image/png'));
}
