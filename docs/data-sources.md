# Data sources

The app makes no network calls at run time and has no backend. No external data is used yet; each song and any data derived from it is listed here, with its licence, in the change that adds it.

## The built-in songs

Every song the game ships with is synthetic, rendered by the project's own code (`src/testset`) and owned by the project. Their audio and rides are licensed CC BY 4.0, credited to surf contributors ([LICENSE-SONGS.md](../LICENSE-SONGS.md), ADR 36); the code that renders them is MIT. The first two, Sunrise and Rush, are plain test songs with exact ground truth. They are written to `public/tracks/` at build time, not committed: as WAV for the analysis tools, which the built app leaves out, and as AAC in MPEG-4 (`.m4a`) for the game, encoded by the operating system's `afconvert` on a Mac or by `ffmpeg` elsewhere (`scripts/encode-aac.ts`).

## The sample pack

The sample pack's ten songs (`src/testset/pack`: Sunset, Watercolor, Petal Parade, Western Waltz, Blues, Jacuzzi Slow Jam, Euphoric, Hyperpop, Liquid, Drum and bass) are synthetic too: each is a written description played by the project's own voice engine (`src/testset/voices`), with no recorded samples and no outside material, and owned by the project. They are rendered to `public/tracks/` like the songs above, in mono at 32 kHz.
