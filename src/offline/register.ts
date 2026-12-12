import { isNative } from '../native/shell.ts';

/**
 * Registers the service worker that keeps the game for use offline (`./sw.js`, written out by the
 * build). Only a built app has one: the dev server serves modules one by one and must never be
 * answered from a cache.
 */
export function registerOffline(): void {
  // The native app carries its own files and has no use for a worker.
  if (!import.meta.env.PROD || isNative() || !('serviceWorker' in navigator)) return;
  const { serviceWorker } = navigator;
  const first = serviceWorker.controller === null;
  window.addEventListener('load', () => {
    serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {
      // No worker (private browsing, an insecure address): the game plays as before, online.
    });
  });
  if (!first) return;
  // On the first visit the worker takes charge after the page has loaded, so what the page has
  // already asked for went past it, and so did what it was still waiting on then (a ride asked
  // for as the worker took over arrives after it). Every song file that did not come through the
  // worker, finished now or later, is asked for once more, through it, so that it is kept: the
  // browser's own cache answers, not the network.
  serviceWorker.addEventListener(
    'controllerchange',
    () => {
      const tracks = `${new URL(import.meta.env.BASE_URL, location.href).href}tracks/`;
      const seen = new Set<string>();
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as PerformanceResourceTiming[]) {
          // A file the worker answered carries the moment it started; one it never saw, none.
          if (entry.workerStart > 0 || !entry.name.startsWith(tracks) || seen.has(entry.name)) {
            continue;
          }
          seen.add(entry.name);
          fetch(entry.name).catch(() => {});
        }
      }).observe({ type: 'resource', buffered: true });
    },
    { once: true },
  );
}
