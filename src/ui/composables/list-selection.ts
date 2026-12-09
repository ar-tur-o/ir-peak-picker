// Selecting rows in a list works like a file list:
//   click             select just this row
//   Ctrl/Cmd + click  add or remove this row
//   Shift + click     select the range from the last clicked row (Ctrl+Shift adds it)

import { select, toggleSelected, ui } from '../../state/ui';

export function useListSelection(orderedIds: () => readonly number[]) {
  let rangeStart: number | null = null;

  return function clickRow(id: number, event: MouseEvent) {
    const ordered = orderedIds();
    const adding = event.ctrlKey || event.metaKey;
    if (event.shiftKey && rangeStart !== null && ordered.includes(rangeStart)) {
      const [from, to] = [ordered.indexOf(rangeStart), ordered.indexOf(id)].sort((a, b) => a - b);
      const range = ordered.slice(from, to + 1);
      select(adding ? [...new Set([...ui.selection, ...range])] : range);
      return;
    }
    if (adding) toggleSelected(id);
    else select([id]);
    rangeStart = id;
  };
}
