/**
 * The one database the app keeps on the device (IndexedDB, ADR 3): the settings, and the
 * player's own songs (ADR 11). Every store is made here, so that every part of the app opens
 * the same version.
 */
const DATABASE = 'surf';
const VERSION = 2;

/** One record under the key `settings`. */
export const KEPT = 'kept';
/** An own song's place in the list, by its id. */
export const SONGS = 'songs';
/** An own song's analysis and rides, by its id. */
export const RIDES = 'rides';
/** An own song's sound, by its id, where the device has no file store to put it in. */
export const SOUNDS = 'sounds';

export function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, VERSION);
    request.addEventListener('upgradeneeded', () => {
      const database = request.result;
      const has = (name: string) => database.objectStoreNames.contains(name);
      if (!has(KEPT)) database.createObjectStore(KEPT);
      if (!has(SONGS)) database.createObjectStore(SONGS, { keyPath: 'id' });
      if (!has(RIDES)) database.createObjectStore(RIDES, { keyPath: 'id' });
      if (!has(SOUNDS)) database.createObjectStore(SOUNDS);
    });
    request.addEventListener('success', () => resolve(request.result));
    request.addEventListener('error', () => reject(request.error ?? new Error('No database')));
    request.addEventListener('blocked', () => reject(new Error('The database is in use')));
  });
}

/** One value read from a store; `all` reads every value in it. Rejects when there is no database. */
export async function readStore(store: string, key: IDBValidKey | 'all'): Promise<unknown> {
  const database = await openDatabase();
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const from = database.transaction(store).objectStore(store);
      const request = key === 'all' ? from.getAll() : from.get(key);
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error ?? new Error('Not read')));
    });
  } finally {
    database.close();
  }
}

/** Changes to one or more stores, all made or none. Rejects when they could not be made. */
export async function writeStores(
  stores: readonly string[],
  change: (store: (name: string) => IDBObjectStore) => void,
): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction([...stores], 'readwrite');
      const failed = () => reject(transaction.error ?? new Error('Not kept'));
      transaction.addEventListener('complete', () => resolve());
      transaction.addEventListener('error', failed);
      transaction.addEventListener('abort', failed);
      change((name) => transaction.objectStore(name));
    });
  } finally {
    database.close();
  }
}
