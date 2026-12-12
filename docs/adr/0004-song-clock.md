# 4. The song owns forward motion

- Status: accepted; amended by [ADR 13](0013-free-ride.md) (air comes from the terrain; no two-beat ramp launch) and [ADR 15](0015-nothing-steps.md) (no camera kick or field-of-view punch)
- Date: 2026-12-09

## Context

A rhythm game is only as good as its sync. Simulated forward motion drifts from the music with frame rate, pauses and audio latency.

## Decision

This is the decision everything else rests on.

- The **only clock** is song time `t`. Each course bakes a monotonic distance function `S(t)` (metres along the wave). The player's position along the wave is always `S(t)`. It is never simulated, so the game cannot drift from the music, at any frame rate, after any pause.
- An event at song time `t` sits at arc length `S(t)`. Speed can vary with the music's energy because it is baked into `S`.
- The player controls only **lateral position** and **height**. Both are simulated in the time domain, at a fixed 120 Hz step, with render interpolation.
- **Jumps are musical.** Gravity is set per course so a tap jump lasts exactly one beat (if the beat period is outside 0.38 to 0.62 s, use half or double). A ramp launch lasts two beats. Take off on a beat and you land on one.
- **Time never slows.** No hit-stop, no slow motion: the music cannot stretch. Impact comes from camera kick, field-of-view punch, splash, haptics and colour.
- **Song time estimate:** `AudioContext.currentTime − startTime − outputLatency − userOffset`, smoothed by a render clock that advances with `performance.now()` and slews toward the audio clock (correct at most 1 ms per frame; snap if off by more than 50 ms). Input uses `event.timeStamp` mapped to song time, so judgments do not depend on frame rate.
- **Pause** stops the source and resumes from the previous bar with a one-bar count-in.

Consequence: the simulation is a pure function `step(state, intents, t)`. It is deterministic, runs headless in Node, and a recorded input list replays exactly. Tests, the bot, replays and ghosts all come from this.

## As built

The function is `step(sim, state, intents, t)` in `src/core/sim.ts`: `sim` is the course and tuning prepared once, and `state` is advanced in place so that stepping allocates nothing. It is pure in the sense that matters here: the state after a step depends only on the state before it, the course, the tuning and the intents whose time has come. Steps are numbered from the start of the song (step `n` is song time `n / 120`), and each intent takes effect on the first step at or after its own time, so the result does not depend on the frame rate. The unit tests hold this at 30, 60, 120 and 144 frames a second and at an uneven pace.

The clock is in two parts. `src/audio/engine.ts` reports the song time being heard, from the audio clock; `src/core/songClock.ts` is the render clock that smooths it for the display and maps input time stamps to song time. Safari reports no output latency, so there the engine falls back to the base latency and the player's calibration offset covers the rest. On resume the music restarts from the start of the bar the pause fell in, and song time runs through the count-in bar before it; the simulation never runs backwards, so the game puts its state back to that bar's.

## Consequences

The simulation is a pure function `step(state, intents, t)`: deterministic, runnable in Node, and replayable from a recorded input list. Tests, the bot, replays and ghosts all rest on this. Nothing may ever change the rate of time.
