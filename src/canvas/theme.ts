// The page's theme colours, for what the canvas draws in screen space (rulers and guides).

import { ref } from 'vue';

export type ThemeColors = Record<'panel' | 'ink' | 'muted' | 'line' | 'teal' | 'accent', string>;

/**
 * Canvas drawing needs real colours, but the page's colours are CSS variables that change
 * with the theme. Resolve them by letting the browser apply each one to a hidden element.
 */
export function themeColors(container: HTMLElement): ThemeColors {
  const probe = document.createElement('span');
  probe.hidden = true;
  container.append(probe);
  const resolve = (name: string) => {
    probe.style.color = `var(--${name})`;
    return getComputedStyle(probe).color;
  };
  const colors = Object.fromEntries((['panel', 'ink', 'muted', 'line', 'teal', 'accent'] as const).map((name) => [name, resolve(name)]));
  probe.remove();
  return colors as ThemeColors;
}

/**
 * A counter that goes up whenever the theme's colours may have changed: the Theme setting
 * (data-theme on <html>), the system's light or dark mode, or a color-scheme the host page sets
 * on <html> (the artifact viewer does). Reading it in a draw redraws on a change.
 */
export function watchThemeChanges() {
  const version = ref(0);
  const bump = () => { version.value++; };
  const media = matchMedia('(prefers-color-scheme: dark)');
  media.addEventListener('change', bump);
  const observer = new MutationObserver(bump);
  observer.observe(document.documentElement, { attributeFilter: ['style', 'data-theme'] });
  return {
    version,
    stop() {
      media.removeEventListener('change', bump);
      observer.disconnect();
    },
  };
}
