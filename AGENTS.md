Surf a Song is a one-thumb music ride for phones, played in portrait. The rider carves across ribbons of surface, one for each instrument of a song and shaped by its sound; forward motion belongs to the song. There is no score and nothing to hit, and nothing on screen jumps to the beat. Built with Vite, React 19, TypeScript 7, three.js (WebGL2) and Web Audio. No backend.

## Library APIs

three.js changes quickly. Do not code from memory: read the installed package's types in `node_modules` first, then the docs for the installed version.

## Rules

- Use npm. Node 24+.
- `src/core` is pure TypeScript: no React, three or DOM imports. Put maths, simulation and data shaping there and unit-test it.
- Song time is the only clock. Position along the path is looked up from song time, never simulated.
- No `Math.random` in game code: use `createRng` from `src/core/rng.ts`.
- The frame loop lives outside React and allocates nothing per frame. React is for the shell and the heads-up display.
- The design decisions are in `docs/adr`. A change that contradicts one starts with a new record, not with code.
- Every data source goes in `docs/data-sources.md`, every dependency in `docs/dependencies.md`, every bundled asset in `THIRD_PARTY_NOTICES.md`.
- `README.md` is the front page, for visitors and users only: what the project is, what it does, how to use and run it, data credits, known limits in a user's words, docs links, licence. Checks, tests, CI, release steps, upkeep scripts, debug flags, repository layout, and anything about agents, plans or how something was verified go in `docs/development.md`, never in the README. `docs:check` enforces it: fix the README, do not loosen the check.

## Browser support

Baseline Widely available, without fallbacks; newer features only behind feature detection. The targets are mobile Safari (and WKWebView) and Chrome for Android.
