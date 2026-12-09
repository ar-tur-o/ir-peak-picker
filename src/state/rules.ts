// Rules that keep the state consistent whoever changes it.

import { watch } from 'vue';
import { commit } from './history';
import { session } from './session';
import { stopCropping, ui } from './ui';

export function startRules() {
  // Cropping ends when the image is no longer the one thing selected, or the step changes.
  watch(() => [ui.selection.join(), session.step], () => {
    const id = ui.cropping;
    if (id !== null && !(session.step === 'markup' && ui.selection.length === 1 && ui.selection[0] === id)) stopCropping();
  });

  // A text item left empty removes itself once it's no longer selected.
  watch(() => [...ui.selection], (now, before) => {
    const kept = new Set(now);
    const empty = new Set(session.markup
      .filter((item) => item.kind === 'text' && !kept.has(item.id) && before.includes(item.id) && !item.text.trim())
      .map((item) => item.id));
    if (!empty.size) return;
    session.markup = session.markup.filter((item) => !empty.has(item.id));
    commit('markup');
  });
}
