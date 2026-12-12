# 37. Deploying releases to GitHub Pages

- Status: accepted
- Date: 2026-12-12

## Context

Surf a Song is a static build: Vite, no server, the songs and their rides as files beside the page (ADR 3). It needs a public URL so people can play it on a phone without cloning or installing anything. `main` carries work between releases, so what goes live should be a release, not every push. The sibling projects built the same way already deploy like this.

## Considered

- **GitHub Pages from a workflow.** Free for a public repository, same account as the code, no extra secrets. Serves under `/<repo>/`, so the build needs a base path. No custom headers.
- **A third-party static host** (Netlify, Cloudflare Pages, Vercel). Preview deploys and custom headers, but another account, another integration and its own terms.
- **Deploy every push to `main`.** Always fresh, but publishes work in progress.

## Decision

GitHub Pages, deployed by `.github/workflows/deploy.yml`:

- Pushing a `v*` tag builds that tag and deploys it. A manual run (`workflow_dispatch`) deploys the ref it is given, or the latest `v*` tag when empty.
- The songs and rides are not in the repository (only the two test songs' AAC are). The workflow installs ffmpeg, runs `npm run courses` to render every built-in song and compile its rides, then builds.
- The build runs `npm run build -- --base "/<repo>/"`. The base is set only there, so local dev, the previews, the browser tests and the native apps keep `/`.
- Every asset path goes through Vite: songs, rides and the service worker are requested under `import.meta.env.BASE_URL`, the manifest's `start_url`, `scope` and icons are relative, and `index.html`'s links are rewritten by the build. The service worker's scope is the base, so the offline copy covers only this app.
- The game has no routes (state is in the page and its query string), so Pages needs no 404 fallback.
- The Pages source is "GitHub Actions", set once in the repository settings.

## Consequences

- The live site is the latest release. Work on `main` goes live only when a tag is pushed.
- A release is: move the changelog's Unreleased entries under the version, set `version` in `package.json`, tag `vX.Y.Z`, push the tag.
- A new absolute URL that skips Vite breaks under the subpath.
- Pages sets its own short cache headers. Built scripts carry a hash in their names; songs and rides do not, and the service worker asks the network for them first, so a rebuilt song reaches a returning visitor on their next play.
- A deploy renders every song from scratch, which takes some minutes; the build job's limit is 30.
