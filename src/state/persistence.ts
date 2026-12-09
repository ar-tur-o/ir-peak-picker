// Saving between visits, in IndexedDB through localForage. Storage can be missing or full;
// the app keeps working either way and says so in the sidebar.

import localforage from 'localforage';
import { toRaw, watch } from 'vue';
import { applySettings, migrateSettings, settings } from './settings';
import { migrateSession, replaceSession, session } from './session';
import { markRestored, setStorageAvailable } from './ui';

const storage = localforage.createInstance({ name: 'ir-peak-picker' });
const SESSION_SAVE_DELAY_MS = 400;

/** Load saved settings and work, if there are any. */
export async function restoreSaved() {
  try {
    const savedSettings = await storage.getItem('settings');
    if (savedSettings) applySettings(migrateSettings(savedSettings));
    const savedSession = await storage.getItem('session');
    if (savedSession) replaceSession(migrateSession(savedSession, settings));
  } catch {
    setStorageAvailable(false);
  }
  markRestored();
}

/** Save settings whenever they change, and the session after a short pause in changes. */
export function startAutosave() {
  watch(settings, () => save('settings', settings), { deep: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  watch(session, () => {
    clearTimeout(timer);
    timer = setTimeout(() => save('session', session), SESSION_SAVE_DELAY_MS);
  }, { deep: true });
}

async function save(key: string, value: object) {
  try {
    await storage.setItem(key, JSON.parse(JSON.stringify(toRaw(value))));
    setStorageAvailable(true);
  } catch {
    setStorageAvailable(false);
  }
}
