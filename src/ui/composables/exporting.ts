// The Export step: the peak list as text, the plot as a PNG, and copying or saving either.

import { computed, ref } from 'vue';
import { assignmentGroup } from '../../domain/assignments';
import { exportPeaks, exportReferences, type TextFormat } from '../../domain/export-text';
import { downloadWithLink } from '../../media/files';
import { renderPlotImage, type ImageInput } from '../../render/export-image';
import { formatX, formatY, rows, xUnit, yUnit } from '../../state/derived';
import { plotImage } from '../../state/scan';
import { session } from '../../state/session';
import { settings } from '../../state/settings';
import { toast } from '../../state/ui';

export type ExportFormat = TextFormat | 'png';

/** The format chosen in the Export step. Not saved: Export opens on CSV. */
export const exportFormat = ref<ExportFormat>('csv');

export const exportText = computed(() => {
  if (exportFormat.value === 'png') return '';
  return exportPeaks(exportFormat.value, rows.value, {
    xUnit: xUnit.value, yUnit: yUnit.value, columns: settings.exportColumns, formatX, formatY,
  });
});

/** The sources behind the assignments, for citing alongside the peak list. */
export const referencesText = computed(() => (exportFormat.value === 'png' ? '' : exportReferences(rows.value)));

const EXTENSIONS: Record<ExportFormat, string> = { csv: 'csv', md: 'md', report: 'txt', png: 'png' };
export const exportExtension = computed(() => EXTENSIONS[exportFormat.value]);
export const exportFilename = computed(() =>
  `${(session.image?.name || 'spectrum').replace(/[^\w.-]+/g, '-')}-${exportFormat.value === 'png' ? 'plot' : 'peaks'}.${exportExtension.value}`);

/** What the picture is made from: the straightened plot and the labelled peaks. */
export const imageInput = computed<ImageInput | null>(() => {
  const plot = plotImage.value;
  if (!plot) return null;
  const { labels } = settings.exportImage;
  const byId = new Map(rows.value.map((row) => [row.id, row]));
  const peaks = session.points.map((point) => {
    const row = byId.get(point.id);
    let label = row ? formatX(row.x) : '';
    const [first, ...others] = row?.assignments ?? [];
    // The main assignment only, so the plot stays readable; "+2" says there are more.
    if (labels === 'assignment' && first) label += `\n${assignmentGroup(first.entry)}${others.length ? ` +${others.length}` : ''}`;
    return { u: point.u, v: point.v, label };
  });
  return {
    image: plot.canvas, layout: plot.layout, peaks,
    baseline: session.baseline, markup: session.markup, margin: settings.marginPercent / 100,
  };
});

/** The PNG at the chosen resolution, made when it's copied or downloaded. */
function makeImage(): Promise<Blob> {
  const input = imageInput.value;
  return input ? renderPlotImage(input, { ...settings.exportImage }) : Promise.reject(new Error('There is no plot to export yet.'));
}

export async function copyExport() {
  if (exportFormat.value === 'png') {
    try {
      // A promise of the image, so the copy still counts as part of the click while it's made.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': makeImage() })]);
      toast('Copied to the clipboard.');
    } catch {
      toast('This browser blocked copying the image. Use Download instead.');
    }
    return;
  }
  await copyText(exportText.value);
}

export const copyReferences = () => copyText(referencesText.value);

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to the clipboard.');
  } catch {
    toast('This browser blocked copying. Select the text in the preview and copy it instead.');
  }
}

// Inside Claude's artifact viewer, files are saved through its downloads API; elsewhere a link does it.
interface Downloads { save(file: { filename: string; data: Blob | string }): Promise<void> }
interface ClaudeHost { use?(name: 'downloads'): Promise<Downloads | null> }
const host = (window as unknown as { claude?: ClaudeHost }).claude;
let downloads: Downloads | null = null;
/** Whether Download can work here: always outside Claude, and inside it once the API is available. */
export const canDownload = ref(!host);
host?.use?.('downloads').then((namespace) => {
  downloads = namespace;
  canDownload.value = !!namespace;
});

export async function downloadExport() {
  const filename = exportFilename.value;
  let data: Blob | string;
  try {
    data = exportFormat.value === 'png' ? await makeImage() : exportText.value;
  } catch (error) {
    toast((error as Error).message);
    return;
  }
  if (!data) return;
  if (!downloads) return downloadWithLink(filename, data);
  try {
    await downloads.save({ filename, data });
  } catch (error) {
    if ((error as { code?: string })?.code !== 'declined') toast("The download didn't go through. Use Copy to clipboard instead.");
  }
}
