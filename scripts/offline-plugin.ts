// The build step that writes the service worker (src/offline/sw.js) into the built app as sw.js,
// with the list of the shell's files filled in: everything the build wrote but the songs and rides
// (tracks/), which the worker keeps as they are played, and source maps. The worker's version is a
// hash of that list; built files carry a hash of their content in their names, so it changes
// whenever the app does. The page itself is listed as './'.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const WORKER = 'sw.js';

/** The files of a built app that make up its shell, as paths relative to its root. */
export function shellFiles(dist: string): string[] {
  return readdirSync(dist, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) =>
      join(entry.parentPath, entry.name)
        .slice(dist.length + 1)
        .replaceAll('\\', '/'),
    )
    .filter(
      (path) =>
        path !== WORKER &&
        path !== 'index.html' &&
        !path.startsWith('tracks/') &&
        !path.endsWith('.map') &&
        !path.split('/').some((part) => part.startsWith('.')),
    )
    .toSorted();
}

/** The worker's source with the shell's files and their version written in. */
export function workerSource(template: string, dist: string): string {
  const hash = createHash('sha256');
  const files = shellFiles(dist);
  for (const file of files) hash.update(file).update(readFileSync(join(dist, file)));
  hash.update(readFileSync(join(dist, 'index.html')));
  return template
    .replace('__SHELL__', JSON.stringify(['./', ...files]))
    .replace('__VERSION__', JSON.stringify(hash.digest('hex').slice(0, 12)));
}

export function offline(): Plugin {
  let dist = 'dist';
  return {
    name: 'surf-offline',
    apply: 'build',
    configResolved(config) {
      dist = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const template = readFileSync(join(import.meta.dirname, '../src/offline/sw.js'), 'utf8');
      writeFileSync(join(dist, WORKER), workerSource(template, dist));
    },
  };
}
