# 10. Library songs

- Status: accepted
- Date: 2026-12-09

## Context

The game ships with ten songs. They must be legal to distribute, suit the analyser, and show off the instrument-driven world.

## Decision

- **Selection criteria:** at least four distinct instrument roles that come and go through the arrangement (the landscape is only as rich as the arrangement); songs published with their stems are preferred; 2:00 to 3:30; steady tempo; clear beat; visible section structure; a tempo spread of about 85 to 175 BPM; ten distinct moods (funk, disco, synthwave, house, drum and bass, lo-fi, psych rock, chillwave, electro, afrobeat as a starting list); ordered as a difficulty curve.
- **Selection is measured.** `scripts/audition.ts` runs the analyser on a candidate folder and reports beat confidence, tempo stability, section count, which layers are present and how much each one changes over the song, and how many bars the generator had to repair. Pick from the top of the report.
- **Licence.** A library song needs one that allows it to be shipped, such as CC0 or CC BY from the Free Music Archive, credited in `THIRD_PARTY_NOTICES.md`. Commissioned music is the upgrade once the game is proven.
- **Until songs are chosen,** development uses two synthetic songs rendered by soundscape's test-set synth as separate drum, bass, lead and chord stems, with exact ground truth. No licence question, and the tests know the true beats.

## Consequences

No library song is chosen yet; the game ships its own synthetic songs (ADR 23, ADR 36) in the meantime.

## As built

**The audition** is `npm run audition -- <folder or file> …` (`scripts/audition.ts`). A candidate is an audio file, or a folder holding `mix.<ext>` and stems named by role; a folder of candidates holds any number of either. Each is analysed as the build analyses it (`analysisOfAudio`), its rides are made at the three intensities, and the report gives a song a line, best first:

- **beat**: how even the beats found are, 0 to 1. It says the beat is steady, not that it is right: a steady beat at the wrong tempo also scores 1.
- **tempo**: how well the tempo holds, 1 less the spread of the local beat length (over runs of 16 beats) as a share of the usual one.
- **bpm**, **sect** (sections found) and **length**.
- **rides**: how many of the three rides pass the ride check (`checkRide`, ADR 14). The "bars repaired" this record first asked for belonged to the lane game's generator, which mended a course bar by bar; the ride generator repairs nothing, so the report gives what the check says of a ride instead, listed under the table.
- **layers**: each layer with the share of the song it plays in and how much its level changes over the song (the spread of its level over spans of 4 s, 0 for a layer that plays evenly throughout, 1 for one that comes and goes). "Heard in the spectrum" marks a candidate with no stems, whose layers are at most three.

The **score** (`src/core/audition.ts`) is a weighted sum, 0 to 1: beat 0.2, tempo 0.15, sections 0.1 (full at four), layers present 0.2 (full at four playing for a tenth of the song or more), change 0.15 (the mean of the four most changing layers), rides 0.15, length 0.05 (full from 2:00 to 3:30). It orders candidates; it does not judge mood, mix or licence, and the weights are a first guess that no real song has yet tested. Nothing is written by the audition: a chosen song is built with `npm run courses -- --from`.

On the two synthetic songs with their stems it gives 0.94 and 0.93; on their mixes alone 0.84 and 0.83, for want of a fourth layer.
