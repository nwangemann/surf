// The build step that leaves the songs' WAV files out of the built app. Each song is written to
// public/tracks twice, as the AAC the game plays and as a WAV for the tools that read samples
// themselves (scripts/encode-aac.ts). It also leaves out the songs that are only for measuring. Vite copies public/ as it is, so without this step the app
// and the native bundles made from it would carry every song twice.
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Removes every WAV from the built app's tracks/ and returns the names removed. */
export function dropWavs(dist: string): string[] {
  const tracks = join(dist, 'tracks');
  let names: string[];
  try {
    names = readdirSync(tracks);
  } catch {
    return [];
  }
  const wavs = names.filter((name) => name.toLowerCase().endsWith('.wav')).toSorted();
  for (const name of wavs) rmSync(join(tracks, name));
  return wavs;
}

/**
 * Removes every file from the built app's tracks/ that belongs to no song in its index.json (the
 * rides and songs built only for measuring), and returns the names removed. Keeps index.json; does
 * nothing when there is no index.
 */
export function dropUnlisted(dist: string): string[] {
  const tracks = join(dist, 'tracks');
  let ids: Set<string>;
  let names: string[];
  try {
    const index: unknown = JSON.parse(readFileSync(join(tracks, 'index.json'), 'utf8'));
    if (!Array.isArray(index)) return [];
    ids = new Set(
      index.flatMap((entry: unknown) =>
        typeof entry === 'object' && entry !== null && 'id' in entry && typeof entry.id === 'string'
          ? [entry.id]
          : [],
      ),
    );
    names = readdirSync(tracks);
  } catch {
    return [];
  }
  const extra = names
    .filter((name) => name !== 'index.json' && !ids.has(name.split('.')[0] ?? ''))
    .toSorted();
  for (const name of extra) rmSync(join(tracks, name));
  return extra;
}

export function songsOnce(): Plugin {
  let dist = 'dist';
  return {
    name: 'surf-songs-once',
    apply: 'build',
    configResolved(config) {
      dist = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      dropWavs(dist);
      dropUnlisted(dist);
    },
  };
}
