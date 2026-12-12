import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { shellFiles, workerSource } from './offline-plugin.ts';

function built(files: Record<string, string>): string {
  const dist = mkdtempSync(join(tmpdir(), 'surf-dist-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(dist, path, '..'), { recursive: true });
    writeFileSync(join(dist, path), text);
  }
  return dist;
}

const FILES = {
  'index.html': '<html></html>',
  'assets/index-abc.js': 'js',
  'assets/index-abc.js.map': 'map',
  'icons/icon-192.png': 'png',
  'manifest.webmanifest': '{}',
  'sw.js': 'old worker',
  'tracks/index.json': '[]',
  'tracks/song.wav': 'sound',
  '.DS_Store': '',
};

it('the shell is what the build wrote, without the songs, the maps and the worker', () => {
  expect(shellFiles(built(FILES))).toEqual([
    'assets/index-abc.js',
    'icons/icon-192.png',
    'manifest.webmanifest',
  ]);
});

it('the worker is given the shell with the page first, and a version that follows the app', () => {
  const template = 'const SHELL = __SHELL__;\nconst VERSION = __VERSION__;\n';
  const source = workerSource(template, built(FILES));
  expect(source).toContain(
    'const SHELL = ["./","assets/index-abc.js","icons/icon-192.png","manifest.webmanifest"];',
  );
  const version = /const VERSION = "([0-9a-f]{12})";/.exec(source)?.[1];
  expect(version).toBeDefined();
  // The same app gives the same version; a changed page, or a changed song, does and does not.
  expect(workerSource(template, built(FILES))).toBe(source);
  expect(workerSource(template, built({ ...FILES, 'index.html': '<html>new</html>' }))).not.toBe(
    source,
  );
  expect(workerSource(template, built({ ...FILES, 'tracks/song.wav': 'other' }))).toBe(source);
});
