/**
 * The settings, kept on the device in IndexedDB (ADR 3): one record in one store. Where there is
 * no database to be had (some private windows) the app runs on the defaults and remembers
 * nothing, without complaint.
 */
import { DEFAULT_SETTINGS, readSettings, type Settings } from '../core/settings.ts';
import { KEPT, readStore, writeStores } from './database.ts';

const KEY = 'settings';

export async function loadSettings(): Promise<Settings> {
  try {
    return readSettings(await readStore(KEPT, KEY));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(settings: Settings): Promise<void> {
  try {
    await writeStores([KEPT], (store) => store(KEPT).put(settings, KEY));
  } catch {
    // Nothing is kept: the settings still hold for this visit.
  }
}
