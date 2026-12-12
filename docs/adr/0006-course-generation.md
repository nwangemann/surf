# 6. Course generation

- Status: superseded by [ADR 14](0014-terrain-from-music.md). The grid, intensity, speed, path, form and overrides carry over; lane patterns do not. The patterns, the arranger, validation by the bot, repair and par are no longer in the code; the shape of a course (`src/core/compile/shape.ts`) and the overrides file's seed and beat shift remain
- Date: 2026-12-09

## Context

Ten library songs at three difficulties, and later any song a player imports, cannot all be authored by hand, yet fully random placement feels meaningless.

## Decision

`compile(analysis, { seed, difficulty }) → Course`, pure and seeded. **Phase 1 builds this as the offline build tool for the library songs. Phase 2 runs the same code in a Worker.** The library courses are generated, then curated with a small overrides file per song (pin a pattern to a bar, move a ramp, shift the beat grid), never hand-authored from nothing.

1. **Grid.** Beats and bars from the analysis; subdivide to eighth notes. Group bars into four-bar phrases inside each section.
2. **Intensity.** Smooth the energy band (2 s), normalise per song. The mean per section gives its **tier**: 0 calm, 1 groove, 2 build, 3 peak. A jump in energy of more than a set amount at a section start marks a **drop**.
3. **Speed and distance.** `v(t) = v0 · (0.85 + 0.45 · intensity)`, slew-limited; integrate to `S(t)`. `v0` scales with difficulty.
4. **Spine.** Pitch from the intensity slope (builds climb, drops plunge, a drop gets a ramp into open air). Yaw from seeded low-frequency noise, turning direction changes at phrase starts. Clamp curvature by speed so the camera never whips.
5. **Events by pattern grammar.** A library of hand-written one- and two-bar **patterns** (3 lanes × eighth-note slots), each tagged with tier, difficulty and kinds. For each bar, score every eligible pattern by how well its rhythm mask matches the bar's real onsets, each event kind against the layer it belongs to (ADR 0012), then pick by weighted seeded choice. Patterns give authored quality; onset matching gives musical fit.
6. **Form.** Sections with the same label use the same seed, so the chorus plays the same way each time and the player learns it. Mirror on the second pass for variety.
7. **Pacing rules.** A breather bar after two dense bars. A ramp on the downbeat that starts tier 3. Rails on sustained passages of the vocals, guitar or synth layer. Droplet lines lead the eye toward the next safe lane.
8. **Validate and repair** (ADR 0007). A bar that fails is replaced with the next-best easier pattern; repeat until the course passes.

Patterns are plain text so cheap models can write many and tests can vet each one:

```
# id: zigzag-ramp   tier: 2,3   diff: 1,2
# slots →  1 + 2 + 3 + 4 +
L:         o . . . o . . .
C:         . . o . . . ^ .
R:         . . . . . . . X
```

(`o` drop, `^` ramp, `O` ring, `=` rail, `X` rock, `#` wall.)

## As built

All eight steps are built, with the overrides file and the build script. Of the overrides the decision lists, pinning a pattern to a bar and shifting the beat grid exist; moving a single ramp does not yet.

- **The pattern format** is as above, with these details. A header names `id`, `tier` and `diff`, in any order. Slots are eighth notes: eight to a bar of four beats, six to a bar of three; a two-bar pattern has twice as many, with an optional `|` between the bars. Neighbouring `=` in a lane are one rail, at least two slots long. A blank line ends a pattern, and any other `#` line is a comment. The parser reports the line of the first thing wrong.
- **The pattern test.** A pattern is sound when it has no wall in every lane at once, and the bot plays it and its mirror image on a straight course, at every difficulty it names and the speed of its highest tier, without a hit and using each kind of thing it offers (a ring nothing can reach fails). The library is tested this way at 100 and 140 BPM.
- **Writing for the jump.** A tap jump taken on a beat is at its top half a beat later and lands on the next beat. So a rock to be jumped, or a ring to be hopped into, goes on the off-beat slot; a ring goes one beat after a ramp, and the landing two beats after it.
- **The library** has 66 patterns: 55 for bars of four beats and 11 for bars of three, at least two for every tier at every difficulty, using all six kinds. The patterns with several rocks or walls are kept off the easiest difficulty, so that the hardest has more than twice its hazards.
- **Intensity** is the mix's loudness averaged over 2 s, against the level only a twentieth of the song exceeds. A section's mean gives its tier: from 0.35 groove, from 0.6 build, from 0.85 peak. On the two synthetic songs every peak is found as a peak and every other section is within one tier of what was written. Each section is judged alone, so two sections with the same label can differ in tier.
- **A drop** is the start of a peak section whose first 3 s are at least 0.1 more intense than the 3 s before. A leap into anything less than a peak is not a drop.
- **Speed** is as above, changing by at most 1.5 m/s².
- **The path** turns one way through each four-bar phrase: the direction flips with probability 0.6 at a phrase start, and always turns back once the heading is 0.9 rad from where the wave set out. It turns at most 0.22 rad/s and at most 0.6 rad in a phrase. Its slope follows the change in intensity over 4 s, up to 0.1 rad, and after a drop it falls at 0.14 rad for 2.5 s. The seed decides the turns; the slopes come from the music alone. No trigonometry is used, so the same course comes out of every JavaScript engine.
- **Choosing a pattern.** A pattern may go on a bar when it names the bar's tier and the difficulty, has the bar's number of slots and, if it is two bars long, fits inside the phrase. Its fit, 0 to 1, is the mean over its things of how strongly the instrument each belongs to sounds within 0.3 of a slot of its moment. The draw is weighted by `0.15 + fit²`, so the best match usually wins and nothing is shut out.
- **Which instrument.** Each kind follows the first layer on its list that the song has and that is playing: rocks and walls the drums; ramps the bass, then drums; droplets the keys, then vocals, synth, guitar; rings the vocals, then synth, keys; rails the guitar, then synth, vocals, keys. The event carries that role. With layers from the spectrum, only the drums' own onsets are trusted; everything else is matched against the onsets of all layers together.
- **Pacing.** The first two bars and the last second are clear. After two bars with five or more things each, the next is a breather (at most two things, no hazard). A peak section opens with a pattern that has a ramp on its first slot. A rail is laid only where its instrument plays through three quarters of it. A pattern is laid mirrored or not so that it is entered in the lane nearest the one the bar before was left in, and never with a hazard in that lane in its first beat: this is how "droplet lines lead toward the next safe lane" is done.
- **Form.** A section with the same label and tier as an earlier one gets that one's patterns bar for bar, mirrored on every second pass. Sections that share a label but not a tier are arranged separately.
- **Validate and repair.** `compile` has the bot play its draft. The pattern on the first bar where something is wrong (the bot is hit, or a thing cannot be seen in time) is replaced by the best match among the patterns with fewer rocks and walls, the course is laid out again and played again, until nothing is wrong. A bar that runs out of easier patterns is left clear, so this always ends. What a repair puts on a section's first pass is what its later passes repeat. `compile` returns the course with the bot's score as its par, the pattern on each bar, and the repairs it made.
- On the two synthetic songs at all three difficulties the bot clears the first draft without a hit, so nothing is repaired; the same holds at 60 and 200 BPM, where a jump lasts half a beat and two beats. Repair is tested by giving `compile` patterns that cannot be played.
- **Overrides** are one JSON file a song, `courses/<id>.json`, with any of: `seed` (build from this seed), `beatShift` (move every beat so many seconds later), and `pins`, each a `bar` (counted from 0, as the build prints them), a `pattern` id or `null` for clear water, and optionally `mirror` and the one `difficulty` it is for. A pin is laid whatever the pattern's tags and the pacing rules say; pinned in a section's first pass, it is what later passes repeat. A pin that cannot be laid (no such pattern, the wrong bar length, a two-bar pattern with one bar left) stops the build with the bar named. A pinned pattern the bot cannot clear is repaired like any other, and the build says so.
- **The build.** `npm run courses` (`scripts/build-courses.ts`) writes `public/tracks/<id>.<difficulty>.json` for each song at the three difficulties, with the song beside them, and prints each course's length, par and repairs; `--bars` adds the pattern on every bar. Until the library's songs are chosen it builds the two synthetic songs from their true beats and stems; it does not yet run the analyser on a recording.
- **Golden courses.** A snapshot test holds a summary of each synthetic song's course at each difficulty (par, length, tiers, what is on every bar, and a hash of the whole file), so any change to what the generator produces shows up in review.

## Consequences

One generator serves both the build and the device. Quality rises by writing more patterns, which is cheap, rather than by changing the algorithm.
