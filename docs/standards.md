# Standards

- Strict TypeScript with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- Components PascalCase, modules camelCase, named exports.
- `src/core` stays free of React, three and DOM imports.
- Randomness is seeded: no `Math.random` in game code.
- Hot paths allocate nothing per frame: reuse vectors and objects.
- Portrait first: the game is designed for a phone held upright in one hand, and every control is reachable by one thumb.
- Every data source is recorded in `docs/data-sources.md`; every dependency is listed in `docs/dependencies.md` (`npm run docs:check` enforces this); every bundled asset is credited in `THIRD_PARTY_NOTICES.md`.
- Conventional Commits. `npm run check` must pass before every commit (pre-commit hook) and in CI.
