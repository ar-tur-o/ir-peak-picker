// Turning the peak table into CSV, a Markdown table or a one-line report.
//
// A table is described by columns ({ title, align }) and rows of already-formatted
// strings, so every format prints exactly what the sidebar shows.

import { assignmentLabel, formatReference, sourcesOf } from './assignments';
import { descriptorList, INTENSITIES } from './baseline';
import type { PeakRow } from './peaks';
import type { Unit } from './units';

export type ColumnKey = 'x' | 'y' | 'baseline' | 'intensity' | 'width' | 'notes' | 'assignment' | 'sources';
export const COLUMN_KEYS: readonly ColumnKey[] = ['x', 'y', 'baseline', 'intensity', 'width', 'notes', 'assignment', 'sources'];
/** Columns left out unless chosen. */
export const COLUMNS_OFF_BY_DEFAULT: readonly ColumnKey[] = ['sources'];

export interface Column { title: string; align: 'left' | 'right' }
export type TextFormat = 'csv' | 'md' | 'report';

export interface TableOptions {
  xUnit: Unit;
  yUnit: Unit;
  /** Which columns to include. */
  columns: Record<ColumnKey, boolean>;
  formatX(value: number): string;
  formatY(value: number): string;
}

/** The label of each column, for the checkboxes that choose them. */
export function columnLabels(xUnit: Unit, yUnit: Unit): { key: ColumnKey; label: string }[] {
  const labels: Record<ColumnKey, string> = {
    x: `${xUnit.quantity} (${xUnit.label})`, y: `${yUnit.quantity} (${yUnit.label})`,
    baseline: 'Baseline', intensity: 'Intensity', width: 'Width', notes: 'Notes', assignment: 'Assignment',
    sources: 'Assignment sources',
  };
  return COLUMN_KEYS.map((key) => ({ key, label: labels[key] }));
}

/** The table as columns and rows of text. `ascii` keeps units spreadsheet-safe. */
export function peakTable(rows: readonly PeakRow[], options: TableOptions, ascii: boolean) {
  const { xUnit, yUnit, formatX, formatY } = options;
  const unitText = (unit: Unit) => (ascii ? unit.ascii : unit.label);
  const notes = (row: PeakRow) => [row.shoulder && 'shoulder', row.split && 'split'].filter(Boolean).join('; ');

  const all: (Column & { key: ColumnKey; cell(row: PeakRow): string })[] = [
    { key: 'x', title: `${xUnit.quantity} (${unitText(xUnit)})`, align: 'right', cell: (row) => formatX(row.x) },
    { key: 'y', title: `${yUnit.quantity} (${unitText(yUnit)})`, align: 'right', cell: (row) => formatY(row.y) },
    { key: 'baseline', title: `Baseline (${unitText(yUnit)})`, align: 'right', cell: (row) => (row.baseline === null ? '' : formatY(row.baseline)) },
    { key: 'intensity', title: 'Intensity', align: 'left', cell: (row) => INTENSITIES.find((i) => i.id === row.intensity)?.label ?? '' },
    { key: 'width', title: 'Width', align: 'left', cell: (row) => row.width || '' },
    { key: 'notes', title: 'Notes', align: 'left', cell: notes },
    { key: 'assignment', title: 'Assignment', align: 'left', cell: (row) => row.assignments.map(({ entry }) => assignmentLabel(entry)).join('; ') },
    { key: 'sources', title: 'Sources', align: 'left', cell: (row) => sourcesOf(row.assignments).map((source) => source.short).join('; ') },
  ];
  const columns = all.filter((column) => options.columns[column.key]);
  return { columns, rows: rows.map((row) => columns.map((column) => column.cell(row))) };
}

/** The peak list in one of the text formats. */
export function exportPeaks(format: TextFormat, rows: readonly PeakRow[], options: TableOptions): string {
  if (format === 'report') {
    return toReport(options.xUnit.label, rows.map((row) => ({ value: options.formatX(row.x), descriptors: descriptorList(row) })));
  }
  const ascii = format === 'csv';
  const table = peakTable(rows, options, ascii);
  return ascii ? toCSV(table.columns, table.rows) : toMarkdown(table.columns, table.rows);
}

/**
 * The sources behind the peaks' assignments, one numbered reference a line, or '' when
 * no peak has an assignment.
 */
export function exportReferences(rows: readonly PeakRow[]): string {
  const sources = sourcesOf(rows.flatMap((row) => row.assignments));
  return sources.map((source, i) => `${i + 1}. ${formatReference(source)}`).join('\n') + (sources.length ? '\n' : '');
}

export function toCSV(columns: readonly Column[], rows: readonly string[][]): string {
  const escape = (cell: string) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  const lines = [columns.map((column) => column.title), ...rows];
  return lines.map((cells) => cells.map(escape).join(',')).join('\n') + '\n';
}

/**
 * A Markdown table whose cells are padded so the columns line up in plain text.
 * Numbers are right-aligned; with a fixed number of decimals, the decimal points line up too.
 */
export function toMarkdown(columns: readonly Column[], rows: readonly string[][]): string {
  const widths = columns.map((column, i) =>
    Math.max(3, displayWidth(column.title), ...rows.map((cells) => displayWidth(cells[i]))));

  const pad = (text: string, i: number) => {
    const space = ' '.repeat(widths[i] - displayWidth(text));
    return columns[i].align === 'right' ? space + text : text + space;
  };
  const line = (cells: string[]) => `| ${cells.map(pad).join(' | ')} |`;
  const divider = columns.map((column, i) =>
    column.align === 'right' ? '-'.repeat(widths[i] - 1) + ':' : '-'.repeat(widths[i]));

  return [line(columns.map((column) => column.title)), `| ${divider.join(' | ')} |`, ...rows.map(line)].join('\n') + '\n';
}

/**
 * The compact form used in papers and lab reports:
 *   IR (cm⁻¹): 3340 (s, br), 2955 (s), 1715 (s)
 */
export function toReport(unitLabel: string, items: readonly { value: string; descriptors: string[] }[]): string {
  const entries = items.map(({ value, descriptors }) =>
    (descriptors.length ? `${value} (${descriptors.join(', ')})` : value));
  return `IR (${unitLabel}): ${entries.join(', ')}\n`;
}

/** Count characters as a text editor shows them (so "⁻¹" counts as two, not more). */
function displayWidth(text: string): number {
  return [...text].length;
}
