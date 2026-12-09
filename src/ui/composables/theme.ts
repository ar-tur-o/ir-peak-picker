// The Theme setting: 'device' leaves the colour scheme to the system; light or dark pins it
// with data-theme on <html> (see :root[data-theme] in styles/base.css). A copy is kept in
// localStorage so index.html can apply it before the page first paints.

import { watch } from 'vue';
import { settings } from '../../state/settings';

export const THEME_STORAGE_KEY = 'irpp-theme';

export function useTheme() {
  watch(() => settings.theme, (theme) => {
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch { /* storage blocked: the theme still applies once settings load */ }
  }, { immediate: true });
}
