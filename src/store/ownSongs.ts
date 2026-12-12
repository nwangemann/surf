/**
 * The player's own songs, kept on the device and nowhere else (ADR 11). A song's sound is the
 * file as it was picked, in the browser's private file store (OPFS); its place in the list, its
 * analysis and its rides are in IndexedDB. Where the file store cannot be written from a page,
 * the sound goes into IndexedDB too.
 */
import type { SongEntry } from '../core/library.ts';
import { ownSongList, type OwnRides } from '../core/ownSongs.ts';
import { readStore, RIDES, SONGS, SOUNDS, writeStores } from './database.ts';

const FOLDER = 'songs';

/** The folder the sounds are kept in, or null where there is no file store. */
async function soundFolder(): Promise<FileSystemDirectoryHandle | null> {
  try {
    const storage = navigator.storage as StorageManager | undefined;
    if (typeof storage?.getDirectory !== 'function') return null;
    return await (await storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
  } catch {
    return null;
  }
}

/** Puts the sound in the file store; false when this browser cannot do that from a page. */
async function writeFile(id: string, sound: Blob): Promise<boolean> {
  const folder = await soundFolder();
  if (!folder) return false;
  try {
    const handle = await folder.getFileHandle(id, { create: true });
    if (typeof handle.createWritable !== 'function') {
      await folder.removeEntry(id).catch(() => {});
      return false;
    }
    const writable = await handle.createWritable();
    await writable.write(sound);
    await writable.close();
    return true;
  } catch {
    await folder.removeEntry(id).catch(() => {});
    return false;
  }
}

/** The own songs, in the order they were added; none where nothing can be kept. */
export async function listOwnSongs(): Promise<SongEntry[]> {
  try {
    const kept = (await readStore(SONGS, 'all')) as { added?: number }[];
    return ownSongList(kept.toSorted((a, b) => (a.added ?? 0) - (b.added ?? 0)));
  } catch {
    return [];
  }
}

/** Keeps a song: all of it or none. Rejects when the device would not keep it. */
export async function saveOwnSong(entry: SongEntry, rides: OwnRides, sound: Blob): Promise<void> {
  const inFiles = await writeFile(entry.id, sound);
  try {
    await writeStores([SONGS, RIDES, SOUNDS], (store) => {
      if (!inFiles) store(SOUNDS).put(sound, entry.id);
      store(RIDES).put(rides);
      store(SONGS).put({ ...entry, added: Date.now() });
    });
  } catch (error) {
    await deleteOwnSong(entry.id);
    throw error;
  }
}

/** A song's analysis and rides; null when it is not there. */
export async function loadOwnRides(id: string): Promise<OwnRides | null> {
  try {
    return ((await readStore(RIDES, id)) as OwnRides | undefined) ?? null;
  } catch {
    return null;
  }
}

/** A song's sound, as the file that was picked; null when it is not there. */
export async function loadOwnSound(id: string): Promise<Blob | null> {
  try {
    const folder = await soundFolder();
    if (folder) return await (await folder.getFileHandle(id)).getFile();
  } catch {
    // Not in the file store: it may be in the database.
  }
  try {
    const kept = await readStore(SOUNDS, id);
    return kept instanceof Blob ? kept : null;
  } catch {
    return null;
  }
}

/** Takes a song off the device: its sound, its rides and its place in the list. */
export async function deleteOwnSong(id: string): Promise<void> {
  const folder = await soundFolder();
  await folder?.removeEntry(id).catch(() => {});
  try {
    await writeStores([SONGS, RIDES, SOUNDS], (store) => {
      for (const name of [SONGS, RIDES, SOUNDS]) store(name).delete(id);
    });
  } catch {
    // Nothing was kept, so there is nothing to take away.
  }
}
