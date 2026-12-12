# 36. The built-in songs are CC BY 4.0

- Status: accepted
- Date: 2026-12-12
- Amends: [ADR 10](0010-library-songs.md) (the songs' licence)

## Context

ADR 10 left the library's licence open while the game ran on synthetic songs. Those songs are now the library: two synthetic test songs and the ten-song sample pack (ADR 23), each written as a description in `src/testset` and played by the project's own voice engine, with no recorded samples and no outside material. The project owns them outright. A public demo of the game serves them as files anyone can download, so they need a licence of their own. The code's MIT licence is written for software and says nothing useful about music.

## Decision

- **The built-in songs' audio and rides are licensed CC BY 4.0**, credited to "surf contributors", in [LICENSE-SONGS.md](../../LICENSE-SONGS.md). Anyone may share and adapt them with credit.
- **The code stays MIT,** the songs' written descriptions in `src/testset` included: they are source code, and anyone can render the songs from them.
- **A song added later from outside the project** carries its own licence, listed in `docs/data-sources.md` and `THIRD_PARTY_NOTICES.md` in the change that adds it (ADR 10).

## Considered

- **CC0.** The simplest to reuse, but it gives up the credit that keeps the songs tied to the game.
- **MIT for everything.** One licence, but a software licence's terms (the notice "in all copies or substantial portions of the Software") sit awkwardly on a sound file.
- **CC BY-NC or BY-SA.** Narrower reuse for no gain to a free demo.

## Consequences

- The README's licence section names both licences.
- A rendered song's file carries no licence inside it; the licence is stated in the repository, beside the code that renders it.
