# 1. Tooling

- Status: accepted
- Date: 2026-12-09

## Context

Surf a Song is a browser game for phones. It needs a fast dev server, strict types and a check that runs before every commit.

## Decision

- Vite 8 with the React TypeScript template, Node 24, npm.
- TypeScript 7 (the native compiler) in strict mode with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.
- oxlint (the template default) instead of ESLint: much faster, with the React hooks rules this project needs. Prettier for formatting.
- Vitest for unit tests, Playwright for browser tests against the production build at a phone-sized viewport with touch.
- Husky runs `npm run check` before each commit; commitlint enforces Conventional Commits. A GitHub Actions workflow runs the same checks.
- MIT licence.

## Consequences

oxlint has fewer plugins than ESLint; if a rule we need is missing, revisit this record rather than running both.
