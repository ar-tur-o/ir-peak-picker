// Turning the peak table into CSV, a Markdown table or a one-line report.
//
// A table is described by columns: { title, align: 'left' | 'right' } and rows of
// already-formatted strings, so both formats print exactly what the sidebar shows.

export function toCSV(columns, rows) {
  const escape = (cell) => (/[",\n]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
  const lines = [columns.map((column) => column.title), ...rows];
  return lines.map((cells) => cells.map(escape).join(',')).join('\n') + '\n';
}

/**
 * A Markdown table whose cells are padded so the columns line up in plain text.
 * Numbers are right-aligned; with a fixed number of decimals, the decimal points line up too.
 */
export function toMarkdown(columns, rows) {
  const widths = columns.map((column, i) =>
    Math.max(3, displayWidth(column.title), ...rows.map((cells) => displayWidth(cells[i]))));

  const pad = (text, i) => {
    const space = ' '.repeat(widths[i] - displayWidth(text));
    return columns[i].align === 'right' ? space + text : text + space;
  };
  const line = (cells) => `| ${cells.map(pad).join(' | ')} |`;
  const divider = columns.map((column, i) =>
    column.align === 'right' ? '-'.repeat(widths[i] - 1) + ':' : '-'.repeat(widths[i]));

  return [line(columns.map((column) => column.title)), `| ${divider.join(' | ')} |`, ...rows.map(line)].join('\n') + '\n';
}

/**
 * The compact form used in papers and lab reports:
 *   IR (cm⁻¹): 3340 (s, br), 2955 (s), 1715 (s)
 * `items` are { value, descriptors: [] } in the order to print.
 */
export function toReport(unitLabel, items) {
  const entries = items.map(({ value, descriptors }) =>
    (descriptors.length ? `${value} (${descriptors.join(', ')})` : value));
  return `IR (${unitLabel}): ${entries.join(', ')}\n`;
}

/** Count characters as a text editor shows them (so "⁻¹" counts as two, not more). */
function displayWidth(text) {
  return [...text].length;
}
