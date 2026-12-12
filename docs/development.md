# Development

How to check, build and inspect Surf a Song. To run it, see the [README](../README.md#run).

## Check

```bash
npm run check
npm run test:e2e
```

`check` runs types, lint, formatting, unit tests and the docs check. The docs check holds `docs/dependencies.md` to `package.json`, keeps development detail out of the README, and fails on wording in the README, changelog, docs and decision records that waits on the maintainer or links into the git-ignored `dev/` notes. `test:e2e` builds the app, serves it on port 4187 and runs the Playwright browser tests at 390 × 844 with touch. The browser tests refuse to start while another `vite preview` of this folder runs.

`npm run size:check` builds into a temporary folder and fails when the app passes a ceiling set at the top of `scripts/size-check.mjs`: the first-screen shell (entry chunk, its static imports and CSS) 450 KB, any one JavaScript chunk 750 KB, a song's AAC 2 MB, a song's three rides together 450 KB (all as served, before gzip). It also lists every chunk. Raise a ceiling only on purpose, in the change that needs it, and update this paragraph.

`check` also reads the README and fails on development detail there (commands like these, CI, release steps, agent files): that belongs in this file.

A pre-commit hook runs `npm run check`, and commit messages follow Conventional Commits (commitlint). CI runs the same check (`.github/workflows/check.yml`).

## Songs and rides

```bash
npm run songs
npm run fixture
npm run courses
npm run courses -- --force
```

- `songs` renders the two plain test songs (mix, four stems and their exact ground truth) to `testset/` in about 3 s.
- `fixture` rewrites the fixture ride (`src/core/__fixtures__/sunrise.ride.json`) and renders its song to `public/tracks/`. `npm run dev` and `npm run build` render it first when it is missing. Rebuild it after changing `src/core/compile/ribbons.ts` or the layout values in `src/core/rideTuning.ts`, and expect the golden rides to need updating too.
- `courses` renders every synthetic song (the two test songs and the sample pack) and builds its rides at the three intensities into `public/tracks/`, each checked by `checkRide` first. A song whose description and rendering code (`src/testset`, `src/analysis` and the core files they import) are unchanged keeps its WAV, AAC and analysis (kept as JSON in `node_modules/.cache/surf-analysis`); one whose analysis and compiling code (`src/core`) are also unchanged keeps its rides and is skipped. After an edit in `src/core` only the rides are made again (about 4 s); `--force` builds everything. Names after the flags build only those songs. A song taken out of `src/testset/songs.ts` is taken off `public/tracks/index.json` on the next run, with its sound, rides and cached analysis; a recording built with `--from` stays listed.
- Songs are written as `<id>.wav` and `<id>.m4a`. The game plays the AAC; the build leaves the WAVs out (`scripts/songs-plugin.ts`). AAC is encoded by `afconvert` on a Mac or `ffmpeg` elsewhere (`scripts/encode-aac.ts`).
- When the generator makes a different ride on purpose, update the golden rides: `npx vitest run src/core/compile/golden.test.ts -u`.
- Built rides in `public/tracks/*.json` are packed (`src/core/packRide.ts`); read one through `unpackRide`.

## Sample pack report

```bash
npm run pack:report
```

Renders every synthetic song, builds its rides and writes a report into the git-ignored `dev/review/pack/`: a spectrogram per song, `strips.png` (each ride's ribbons over time in its theme's colours, launches marked) and `report.md` (length, render time, AAC size, audition score, ride checks, the brief, the audio checks, and the fingerprint distances, with pack pairs as close as the two test songs marked). About 40 s.

## Measuring

- `npm run measure`: builds, serves on port 4188 and runs the fixture ride with the autopilot in headless Chromium on the GPU; prints script and drawing time a frame, frame intervals, draw calls, triangles and what dynamic resolution did. `-- --scale=1` holds the scene scale, `--viewport=780x1688` sets the canvas, `--alloc` samples allocations by function, `--throttle=4` slows the processor, `--query='t=28'` sets the game's URL parameters, `--seconds=10` the length. ADR 9 "Measured" has the figures to compare against.
- `npm run measure:load`: builds, serves on port 4189 and times a first visit at phone size on a slowed network (`-- --network=3g`, `--runs=1`, `--no-build`).
- `npm run measure:creator`: times adding a song of one, four and eight minutes (ADR 11).
- `npm run score:layers`: scores the layer methods against the test songs' true parts (ADR 12).
- `npm run audition`: runs the analyser on a folder of candidate songs (ADR 10).

## Building for a subpath

`npm run build` serves the app from the site's root (`/`), as the native apps and the local previews want. To host it under a path, such as a GitHub Pages project site at `https://<owner>.github.io/surf/`, pass Vite's base: `npm run build -- --base /surf/`. The page's links, the manifest, the service worker's scope and every fetch of a song or ride follow `import.meta.env.BASE_URL`, so nothing else changes. `--outDir` may be any folder, absolute or relative.

## Releasing

The live demo is the latest release, deployed to GitHub Pages by `.github/workflows/deploy.yml` (ADR 37). Pushing a `v*` tag builds that tag: it installs ffmpeg, renders every song and its rides (`npm run courses`), builds with `--base "/<repo>/"` and publishes `dist/`. A manual run of the workflow deploys the ref it is given, or the latest tag. To release: move the changelog's Unreleased entries under the version, set `version` in `package.json`, tag `vX.Y.Z` and push the tag. The repository's Pages source must be set to "GitHub Actions" once.

## Native apps

`npm run native` builds the web app and copies it into the iOS and Android projects (`ios/`, `android/`); open `ios/App/App.xcodeproj` in Xcode, or `android/` in Android Studio, to run them. `npm run icons` redraws the app icons.

## Debug URLs

A frame is a pure function of the ride, song time and state, so these give an exact, repeatable picture (ADR 7).

- `?course=<id>` opens a built ride (`synth-01-sunrise`, `pack-10-dnb`, …; `npm run courses` first), downhill (ADR 30), at `?intensity=<0|1|2>` (default 2). Without it the game rides the fixture ride.
- `?bot=1` hands the ride to the autopilot.
- `?t=<seconds>` starts at that song time; the ride up to there is simulated with no input, so add `?bot=1` to find the rider on a ribbon.
- `?freeze=1` draws the one frame at `t` and stops, with no sound. `?bot=1&t=30&freeze=1` is the standard screenshot URL.
- A ride opened by its address is on the Enhanced terrain, the default (ADR 32, 38): `?course=synth-01-sunrise&bot=1&t=20&freeze=1` is a frame of the rider grinding an upper rail beside a ledge. `?terrain=calm` rides the Calm terrain.
- `?theme=<id>` draws the ride in another theme (`open-sea`, `sunset`, `blue-hour`, `night-drive`, `candy`, `dawn-mist`, `canopy`, `meadow`, `high-noon`, `hot-tub`, `daybreak`).
- `?taper=1` tries tapered ribbon edges (ADR 34) at 0.4 of the half-width, `?taper=<share>` at another share (up to 0.9).
- `?quality=off` holds the scene at full resolution; `?scale=0.7` holds that scale (0.5 to 1).
- `?rider=<colour>` and `?board=<board>` dress the rider for a ride opened by its address.
- `?tune=1` shows the tuning panel: the ride's numbers and each instrument's ribbon shape, with the changed values as JSON.
- `?soundcheck=1` opens the sound check (render clock against audio clock); `e2e/sync.spec.ts` runs it muted.

`main.game` carries `data-phase` (`frozen`, `playing`, `ended`, …), `data-across`, `data-airborne`, `data-grinding`, `data-rotation` and `data-terrain`: wait on these in scripts and tests instead of sleeping.
