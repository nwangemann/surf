# 12. Instrument layers: the landscape is the arrangement

- Status: accepted; amended by [ADR 15](0015-nothing-steps.md) (no pops on hits; a hit may only start something that travels) and [ADR 14](0014-terrain-from-music.md) (each playing layer is a ribbon of surface to ride, in place of the gameplay column) and [ADR 13](0013-free-ride.md)
- Date: 2026-12-09

## Context

The landscape should come from the instruments in the song, with a coherent colour for each, rather than from generic frequency bands.

## Decision

The world is a picture of what is playing. Each instrument role has a place, a family of forms and a colour. When a layer plays, its part of the world is alive; when it drops out, that part goes still and pale. When the bass comes in, the ground blooms. The player sees the arrangement.

| Role   | Where it lives                         | Forms                                                 | Reacts to                   | Hue (offset from the song's base) | Gameplay it drives                         |
| ------ | -------------------------------------- | ----------------------------------------------------- | --------------------------- | --------------------------------- | ------------------------------------------ |
| Bass   | The ground and the body of the wave    | Slow swells, dunes, deep-water glow                   | Envelope: height and glow   | 0° (deep, low lightness)          | Speed feel, ramps at drops                 |
| Drums  | The edges of the wave, near the player | Pillars and pads that thump, spray and sparks         | Onsets: each hit is a pop   | +180° (hot accent, high chroma)   | Rocks and walls on kick and snare patterns |
| Vocals | The sky                                | Aurora ribbons, the sun, birds                        | Envelope and presence       | +60° (warm, light)                | Droplet lines and rings                    |
| Guitar | Mid-ground, both sides                 | Vines, arches, giant flowers that grow along the path | Onsets grow, envelope sways | +120°                             | Rails on held notes                        |
| Keys   | Mid-ground, floating                   | Stepping stones, bubbles, lily pads                   | Onsets                      | +240°                             | Droplets                                   |
| Synth  | The far distance and the air           | Crystals, floating monitors, grids, light beams       | Envelope and onsets         | +300° (neon, highest chroma)      | Rails and rings                            |

- **One palette per song, fixed role relationships.** The base hue comes from the song's key (around the circle of fifths), so every song has its own colour world, while the relationships between roles are the same in every song. After two songs a player knows the hot accent is always the drums.
- **Cohesion rules:** role colours share one chroma and lightness scheme and differ in hue; each role gets three tints (shadow, body, glow) from its hue; paper and ink are neutral tints of the base. Checked by a unit test on contrast between neighbouring roles, and on events against the wave.
- **Events wear their layer's colour.** A droplet line that follows the vocal is the vocal colour. This is the Guitar Hero link: you can see which instrument you are playing along with.
- **Presence is the main signal.** `active` spans drive a slow bloom in and fade out for each layer's region (about one bar). `env` drives continuous motion. `onsets` drive pops. `share` sets how much of the world a layer gets, so a song that is mostly synth is mostly crystal.
- **Missing roles are fine.** A song with no guitar has no vines. A voice-and-piano ballad is a sky and stepping stones over still water, and that is correct.
- **Cost:** one instanced draw per layer plus the sky and wave, inside the render budget (ADR 0009). The app plays the normal mixed song; stems are never shipped, only their envelopes (a few kilobytes).

**Where layers come from.** The contract is the same either way; `layerSource` records which.

| Source                                                                                                                                                                                        | Used for                                         | Quality                                                                          | Cost                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| **Real stems**, published with the song                                                                                                                                                       | Library songs, when available                    | Exact                                                                            | None. Prefer these songs                                                       |
| **Offline stem separation** (Demucs six-stem model, run on the Mac by `scripts/build-courses.ts`)                                                                                             | Library songs without stems                      | Good for drums, bass and vocals; fair for guitar and keys; synth is what remains | Free, minutes per song, build time only. Check the weights' licence before use |
| **Spectral layers**, no model: bass (low band), drums (percussive part of a harmonic/percussive split), vocals (centre-panned harmonic mid band), and one "harmony" layer for everything else | Phase 2 baseline on the phone                    | Honest about four roles. Cannot tell guitar from synth                           | Seconds, pure TypeScript, always available                                     |
| **On-device stem separation** (the same model through ONNX Runtime Web on WebGPU)                                                                                                             | Not planned (decided after a measurement, below) | Same as offline                                                                  | A 285 MB model download, minutes per song and gigabytes of memory on a laptop  |
| Server-side separation                                                                                                                                                                        | Not planned                                      | Same                                                                             | Infrastructure, upload of the user's music, copyright exposure                 |

So phase 1 gets the full instrument world on all ten songs at no run-time cost, because separation happens at build time. A player's own song gets the spectral method's four honest roles. A six-role "full colour" analysis on the device was to follow if it proved practical; it was measured and is not being built (below).

## As built

The first two layer worlds, the bass's swells beside the wave and the drums' pillars, were built for the lane game and went with it: under ADR 13 an instrument's place in the world is its ribbon, and what grows beside each ribbon is still to be built. What they established is kept:

- **The signal** (`src/core/layerSignal.ts`). Each layer world reads two numbers for its layer at the song time being drawn: presence, which rises over one bar when the layer starts playing and falls over one bar when it stops; and loudness, as a mean over 0.8 s. Both are functions of song time alone. The pop, which jumped on each hard hit, is gone (ADR 15): a track keeps the times of the hard hits instead, and they only start ripples.
- **Hard hits.** A ride's layers carry their onsets, and a hard hit is a note of strength 0.6 or more. For a layer without onsets a hit is a sharp rise in the envelope (30 values a second): on the two synthetic songs every hit found this way is a real one, within 50 ms; it finds about a third to two thirds of all the notes played and passes over the soft ones between them.
- **Nothing follows a single hit** (ADR 15). The loudness a layer world reads is a mean over 0.8 s, and the pop no longer exists: the swell's lift on a note and the pillars' jump, widening and flash were taken out.

What grows beside each ribbon, as it is built:

- **The voice** (`src/render/skyRibbons.ts`): five curtains of light in the sky round the sun, 6° to 27° above the horizon, in a pale and a deep tint of the vocals' colour. They bloom in over a bar when the voice starts and fade over a bar when it stops; they stand between half and their whole height, and brighter, with the voice's loudness as a mean over 0.8 s; their folds and rays drift with song time. One instanced draw of 480 triangles on the far plane, after the sky, so the world covers them. The sun's disc and halo already swelled with the voice (ADR 9). Birds are not built.
- **The guitar** (`src/render/vineArches.ts`): an arch of vine over its ribbon every 24 m of the path, rooted in the sea 0.7 m outside each edge, its crown 9 m above the ribbon's top so the camera passes under it; leaves along it, a flower at the crown and at each foot, in the guitar's shadow, body and glow tints. They stand at fixed places, so riding under them shows the speed. An arch is as grown as the ribbon under it is risen, so the vines come and go with the guitar; all of them stand up to 1.5 m taller with its loudness as a mean. One instanced draw of at most ten arches, 468 triangles each. Onsets grow nothing (ADR 15), and the vines do not sway.
- **The keys** (`src/render/steppingStones.ts`): flat stones floating along both sides of its ribbon, one every 8 m of the path on alternating sides, 0.4 m outside the ribbon's skirt and 1.5 to 3.2 m over its top, climbing and descending like a stair; three bubbles hang over each. In the keys' shadow, body and glow tints, unlit, with the light painted into each face so the bubbles glow; the section's mood dims them a little. A stone is as far out of the sea and as large as the ribbon beside it is risen, so they come and go with the keys; all of them float up to 0.9 m higher with its loudness as a mean, and each bobs 0.14 m over about nine seconds of song time. One instanced draw of at most 25 stones, 140 triangles each. Onsets move nothing (ADR 15). Lily pads are not built.
- **The synth** (`src/render/crystals.ts`): clusters of four six-sided crystals standing in the sea 30 to 40 m from the middle of the path, beyond the outermost ribbon, one every 14 m on alternating sides, 15 to 28 m tall, each sending a thin beam of light five times its height straight up. In the synth's shadow and body tints with the beam in a pale glow tint, unlit, the light painted into each face from where the sun stands; the distance takes their colour as it does the water's. A cluster is as far out of the sea as the synth's ribbon is risen at that place along the path, so they come and go with the synth; all of them stand up to a third taller with its loudness as a mean. One instanced draw of at most 16 clusters, about 100 triangles each. Onsets move nothing (ADR 15). Monitors and grids are not built.
- **The bass** (`src/render/dunes.ts`): long low dunes breaking the sea just outside the outermost ribbon on either side, wherever that is at each place, so the bass's ground closes in round a lone ribbon and stands back from a full band. One every 17 m of the path on alternating sides, 9 to 17 m across and about twice as long, 1.3 to 3.3 m high, in the bass's shadow and body tints, unlit with the light painted in. A dune is as far out of the sea as the bass's ribbon is risen at that place along the path; all of them stand between half and their whole height with its loudness as a mean. One instanced draw of at most 15 dunes, 63 triangles each. The deep-water glow is not built.
- **The drums** (`src/render/drumPads.ts`): a round pad on a post standing in the sea 0.3 m outside the skirt of the drums' ribbon, every 5 m of the path on alternating sides, its top 0.25 m over the ribbon's edge: a fence that shows the speed to a rider on the drums. In the drums' tints, the tops in the glow tint, unlit. A pad is as far out of the sea as the ribbon beside it is risen; all of them stand up to 0.6 m higher with the drums' loudness as a mean. One instanced draw of at most 34 pads, 42 triangles each. No pad moves to a hit (ADR 15): the hits send the ripples. Spray and sparks belong to the rider's answers (ADR 13).

**Themes** (ADR 23): the colours here are a theme's. `themePalette` builds each role's tints under the theme's base and role hues and its chroma and lightness scales, and the cohesion checks above (every pair of roles clearly apart, every role readable against the wave) are held for every theme by unit tests.

## Measured

The methods are scored on the two synthetic songs, whose parts are known exactly (`npm run score:layers`; December 2026). "Envelope" is the correlation of a layer's loudness curve with the true part's; "activity" is the share of the song in which playing-or-resting agrees with the truth; "onsets" is the F-measure of detected note starts within 50 ms. Ranges cover both songs.

| Method           | Layer                           | Envelope  | Activity | Onsets (F) |
| ---------------- | ------------------------------- | --------- | -------- | ---------- |
| Stems            | drums, bass, keys, vocals       | 1.00      | 99–100%  | 92–100%    |
| Spectral, stereo | drums                           | 0.77–0.83 | 91–94%   | 95%        |
|                  | bass                            | 0.68–0.78 | 90–100%  | 59–71%     |
|                  | vocals                          | 0.97      | 73–94%   | 44–60%     |
|                  | synth (the rest)                | 0.74–0.77 | 71–80%   | 39–46%     |
| Spectral, mono   | drums                           | 0.76–0.81 | 91–92%   | 95%        |
|                  | bass                            | 0.68–0.78 | 90–100%  | 59–71%     |
|                  | synth (voice and keys together) | 0.96–0.97 | 73–100%  | 41–43%     |

Each method takes about a second for a 70 to 100 second song on a laptop.

What this says about the spectral method:

- Its loudness curves and its playing-or-resting spans are good enough to drive the landscape.
- Its drum onsets are precise (99% of those it reports are real) and nearly complete.
- Its onsets for the pitched layers are not reliable: the overtones of the bass and traces of the drums land in them. A course built from spectral layers takes its rhythm from the drum onsets and from the onsets of the whole mix, and uses the pitched layers for loudness and presence only.
- The stereo figures are a favourable case: the voice is dead centre and the keys are panned wide (level on the far side cut to a fifth). Real mixes are less tidy, and a centred guitar or synth will be read as voice.
- The offline script (`scripts/separate.sh`) has not been run yet, so there are no figures for it.

### On-device stem separation

One run of the six-stem Demucs model in a browser (December 2026), outside the app: [`kramp/htdemucs-6s-webgpu-onnx`](https://huggingface.co/kramp/htdemucs-6s-webgpu-onnx) with ONNX Runtime Web 1.31.1, in headless Chromium on a laptop (Apple M1 Pro, 16 GB) that was also doing other work. **Not a phone.** The song is a synthetic one (`synth-02-rush`, mono) repeated to 240 s, cut into 41 segments of 7.8 s that overlap by a quarter.

|                                             | WebGPU                        | WASM (4 threads) |
| ------------------------------------------- | ----------------------------- | ---------------- |
| Download: the model                         | 285 MB                        | 285 MB           |
| Download: the runtime, before compression   | 29 MB                         | 15 MB            |
| Session creation (files from the same Mac)  | 1.5 s                         | 0.9 s            |
| A segment, median                           | 2.9 to 3.1 s                  | 3.6 s            |
| The whole 240 s                             | 120 to 126 s                  | 151 s            |
| Most memory held (macOS physical footprint) | 4.9 GB (GPU 3.7, page 1.4 GB) | 2.8 GB           |

The memory figure is the highest sum, sampled about twice a second, for the page's process and the GPU process; before the model was loaded they held under 0.1 GB. The page keeps each stem as mono at 22.05 kHz.

No output held a NaN. Against the song's true parts, the correlation of loudness curves (50 ms) was 1.00 for the drums, 0.86 for the bass and 0.72 for the voice (the mix on its own: 0.81, 0.61, 0.48). This only shows that the model ran correctly: synthetic parts say little about how it does on real music, and guitar and piano were not scored. WASM gave the same output as WebGPU.

Not measured: any phone, WebKit, the time and heat on a phone, and real songs. The weights' licence is not settled.

**Decision (December 2026): no-go.** On-device separation is not built, and a player's own song keeps the spectral layers.

- The memory held, 4.9 GB on WebGPU and 2.8 GB on WASM, is unlikely to be allowed to a phone's web view. This is a judgement from the laptop figures; no phone was tried.
- The model alone is a 285 MB download, well over the 80 to 170 MB this record had guessed.
- A four-minute song took two to two and a half minutes on a laptop, so a phone would take longer.
- ONNX Runtime Web 1.31.1's README marks WebGPU as unsupported in Safari on iOS and macOS, which leaves WASM there.
- The weights' licence is not settled.

Not tried, and where to start if this is looked at again: the smaller exports (136 MB with six stems at 16-bit weights, 126 MB with four stems) and the runtime's memory settings.

## Consequences

Library songs get the full instrument world at no run-time cost. Imported songs have four roles (three from a mono file) and cannot tell guitar from keys or synth.
