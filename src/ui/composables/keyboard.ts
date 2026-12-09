// App-wide keyboard shortcuts. The canvas handles its own keys (see canvas/plot-canvas.ts).

import { redo, undo } from '../../state/history';
import { currentStep } from '../../state/derived';
import { deleteItems, selectAll } from '../../state/items';
import { closeAssignments, select, stopCropping, ui } from '../../state/ui';
import { hasCanvas, toggleControls, toggleSidebar } from './layout';

export function listenForShortcuts() {
  const onKeyDown = (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const typing = ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName);
    if (typing || document.querySelector('dialog[open]') || ui.gesture === 'grab') return;
    const command = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (command && event.key === '\\') { event.preventDefault(); toggleSidebar(); return; }
    if (command && key === 'z') { event.preventDefault(); if (event.shiftKey) redo(); else undo(); return; }
    if (command && key === 'y') { event.preventDefault(); redo(); return; }
    if (event.key === '?' && hasCanvas.value) { event.preventDefault(); toggleControls(); return; }
    if (event.key === 'Escape' && ui.assignFor !== null) { closeAssignments(); return; }
    if ((event.key === 'Escape' || event.key === 'Enter') && ui.cropping !== null) { event.preventDefault(); stopCropping(); return; }

    if (!currentStep.value.items) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteItems(ui.selection); }
    if (command && key === 'a') { event.preventDefault(); selectAll(); }
    if (event.key === 'Escape') select([]);
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
