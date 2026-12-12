// The service worker: what makes the game open and play with no network (ADR 3, "As built: the
// installed app"). The build writes this file out as sw.js with the two values below filled in
// (the offline plugin in vite.config.ts); it is not bundled and imports nothing.
//
// - The shell (the page, its scripts and styles, the icons) is fetched and kept when the worker
//   is installed, under a name that changes with every build. It is answered from there.
// - A song's list entry, its rides and its sound (everything under tracks/) are asked of the
//   network first and kept as they pass; with no network the kept copy answers. So a song that
//   has been played once can be played again offline, and a rebuilt song is never stale online.
// - A new build's worker waits until every open page of the old one has closed.

/** Every file of the shell, relative to this file. Filled in by the build. */
const SHELL = __SHELL__;
/** A hash of the shell's file names. Filled in by the build. */
const VERSION = __VERSION__;

const SHELL_PREFIX = 'surf-shell-';
const SHELL_CACHE = SHELL_PREFIX + VERSION;
const TRACKS_CACHE = 'surf-tracks';
const scope = new URL(self.registration.scope);
/**
 * A kept answer is found by its address alone. Some servers mark answers as varying with the
 * asking page's origin, and a script asks with other headers than the worker did when it kept the
 * file; everything kept here is this app's own and the same whoever asks.
 */
const KEPT = { ignoreVary: true };

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      // Past the browser's own cache, so that an old copy is not kept under a new name.
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith(SHELL_PREFIX) && name !== SHELL_CACHE)
            .map((name) => caches.delete(name)),
        ),
      )
      // The page that installed the worker is served by it from now on, not from its next visit.
      .then(() => self.clients.claim()),
  );
});

/** The network's answer, kept on the way; the kept answer when the network gives none. */
async function networkFirst(request, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    // A server with no such file may answer with the page itself: that is not kept as a song.
    const isPage = (response.headers.get('content-type') ?? '').includes('text/html');
    if (response.ok && fallbackKey === undefined && !isPage) {
      // A full store must not fail the answer.
      cache.put(request, response.clone()).catch(() => {});
    }
    return response;
  } catch (error) {
    const kept = await cache.match(fallbackKey ?? request, KEPT);
    if (kept) return kept;
    throw error;
  }
}

async function shellFirst(request) {
  const cache = await caches.open(SHELL_CACHE);
  return (await cache.match(request, KEPT)) ?? fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const path = url.pathname.slice(scope.pathname.length);
  if (request.mode === 'navigate') {
    // The page, whatever its parameters: the newest when there is a network.
    event.respondWith(networkFirst(request, SHELL_CACHE, './'));
  } else if (path.startsWith('tracks/')) {
    event.respondWith(networkFirst(request, TRACKS_CACHE));
  } else {
    event.respondWith(shellFirst(request));
  }
});
