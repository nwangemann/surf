// Builds the app into a temporary folder and fails when the download passes a ceiling, so growth
// is noticed in the change that causes it. Checked (sizes are the files as served, before gzip):
// - shell: the entry chunk, everything it imports statically and the CSS, which the first screen needs;
// - chunk: each JavaScript chunk on its own (the ride's renderer and the creator are loaded later);
// - song: the largest song's AAC;
// - rides: the largest song's three rides together.
// It also lists every JavaScript chunk.
// Raise a ceiling only on purpose, in the change that needs it, and update docs/development.md.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';

const KB = 1024;
const CEILING = {
  shell: 450 * KB,
  chunk: 750 * KB,
  song: 2048 * KB,
  rides: 450 * KB,
};

// Inside the repository: the offline plugin joins the project root with the output folder.
const out = mkdtempSync(join(process.cwd(), 'node_modules', '.surf-size-'));
try {
  if (!existsSync('public/tracks/synth-01-sunrise.wav'))
    execFileSync('node', ['scripts/ensure-fixture.ts'], { stdio: 'inherit' });
  execFileSync(
    'npx',
    [
      'vite',
      'build',
      '--outDir',
      relative(process.cwd(), out),
      '--manifest',
      '--logLevel',
      'error',
    ],
    { stdio: 'inherit' },
  );
  const size = (file) => statSync(join(out, file)).size;
  const manifest = JSON.parse(readFileSync(join(out, '.vite', 'manifest.json'), 'utf8'));

  const shellFiles = new Set();
  const visit = (key) => {
    const chunk = manifest[key];
    if (!chunk || shellFiles.has(chunk.file)) return;
    shellFiles.add(chunk.file);
    for (const css of chunk.css ?? []) shellFiles.add(css);
    for (const dep of chunk.imports ?? []) visit(dep);
  };
  for (const [key, chunk] of Object.entries(manifest)) if (chunk.isEntry) visit(key);

  const scripts = readdirSync(join(out, 'assets'))
    .filter((f) => f.endsWith('.js'))
    .map((f) => `assets/${f}`);
  const biggest = scripts.reduce((a, b) => (size(b) > size(a) ? b : a));

  const tracks = readdirSync(join(out, 'tracks'));
  const songs = tracks.filter((f) => f.endsWith('.m4a'));
  const ridesOf = (id) => tracks.filter((f) => f.startsWith(`${id}.`) && f.endsWith('.json'));
  const rideTotals = songs.map((f) => {
    const id = f.replace(/\.m4a$/, '');
    return { id, bytes: ridesOf(id).reduce((sum, r) => sum + size(`tracks/${r}`), 0) };
  });
  const bigSong = songs.reduce((a, b) => (size(`tracks/${b}`) > size(`tracks/${a}`) ? b : a));
  const bigRides = rideTotals.reduce((a, b) => (b.bytes > a.bytes ? b : a));

  const measured = {
    shell: [[...shellFiles].reduce((sum, f) => sum + size(f), 0), 'shell'],
    chunk: [size(biggest), biggest],
    song: [size(`tracks/${bigSong}`), bigSong],
    rides: [bigRides.bytes, bigRides.id],
  };

  console.log('JavaScript chunks (minified, gzipped):');
  for (const file of scripts.toSorted((x, y) => size(y) - size(x))) {
    const gz = gzipSync(readFileSync(join(out, file))).length;
    console.log(
      `  ${file.padEnd(40)} ${(size(file) / KB).toFixed(0).padStart(5)} KB ${(gz / KB).toFixed(0).padStart(5)} KB`,
    );
  }

  const report = (k) =>
    `${k} ${(measured[k][0] / KB).toFixed(0)} KB (${measured[k][1]}, ceiling ${(CEILING[k] / KB).toFixed(0)} KB)`;
  const over = Object.keys(CEILING).filter((k) => measured[k][0] > CEILING[k]);
  if (over.length > 0) {
    console.error(`size:check failed, over the ceiling: ${over.map(report).join(', ')}`);
    process.exit(1);
  }
  console.log(`size:check passed: ${Object.keys(CEILING).map(report).join('; ')}`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
