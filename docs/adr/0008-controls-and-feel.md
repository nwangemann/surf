# 8. Controls and feel

- Status: superseded by [ADR 13](0013-free-ride.md). The lane simulation, its controls, the score and flow are no longer in the code
- Date: 2026-12-09

## Context

The game is played with one thumb on a phone held upright. Feel is tuned by hand, so the numbers must be easy to change without touching code.

## Decision

One thumb, anywhere on screen, through an input layer that emits **intents** (`steer x`, `jumpDown`, `jumpUp`, `dive`). Schemes are swappable without touching the simulation.

- **Default scheme:** horizontal drag carves (relative, not absolute: the thumb never has to be under the surfer). A tap jumps: either a quick touch by the steering thumb or any second finger. Holding the jump floats (extends the apex by up to half a beat). Swipe down dives (3× gravity; an early landing on a beat scores).
- **Alternative behind the same interface:** swipe up to jump, for a strict one-finger game. The choice between them was to be made by playing on a real phone.

Starting values. All live in `src/core/tuning.ts`, editable at run time from a debug panel and exportable as JSON, so tuning by hand never needs a code change:

| Constant                  | Start                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lanes                     | 3, centres at −1.6, 0, +1.6 m; wave 5 m wide; lateral position continuous, light pull toward lane centres on release                                                      |
| Lateral response          | critically damped spring, ω = 18 rad/s; full width = 55% of screen width of drag                                                                                          |
| Forward speed `v0`        | 14, 17, 20 m/s by difficulty; up to +45% at peak intensity                                                                                                                |
| Tap jump                  | height 1.6 m, airtime one beat (clamped 0.38 to 0.62 s), `g = 8h / T²`                                                                                                    |
| Ramp launch               | height 4 m, airtime two beats                                                                                                                                             |
| Jump buffer / coyote time | 120 ms / 90 ms                                                                                                                                                            |
| Timing windows            | perfect ±50 ms, good ±110 ms                                                                                                                                              |
| Sight time                | every object visible ≥ 1.2 s ahead                                                                                                                                        |
| Camera                    | 6 m behind, 3 m up, vertical FOV 70°; +8° FOV at peak; 6° roll into carves; looks 0.4 s ahead along the spine                                                             |
| Flow meter                | 0 to 1, resting at 0.3; +0.02 per pickup, +0.05 per perfect, −0.25 per hit; above rest it drains 0.015 a second; multiplier ×1 at rest to ×8, one equal band of flow each |

## As built

`src/core/sim.ts` and `src/core/tuning.ts` are the reference. What the simulation settled beyond the table:

- **A fifth intent, `release`,** says the steering thumb lifted; it is what applies the pull toward the nearest lane. `steer x` carries the target position in metres, so the input layer turns a relative drag into a target and the bot can name one directly.
- **Airtime follows the local beat.** A jump taken at time `t` comes down at the song time `jumpBeats` beats later in the beat grid, so it stays musical where the tempo moves; gravity is `8h / T²` for that `T`.
- **Float** starts only at the top of a held tap jump, not on the way down and not in a ramp launch. **Dive** multiplies gravity from where the surfer is; it does not cancel upward speed.
- **Rails lie on the water.** A rail is ridden by landing on it or riding onto it inside its width, for as long as the surfer stays on it; it scores by the second. A raised rail would be reached before the beat it is placed on, which would break the rule that a jump taken on a beat lands on one.
- **Coyote time is forgiveness at a ramp,** the one edge on a wave whose rails lie flat: a tap jump begun up to 90 ms before a ramp still takes the ramp's launch, and a press up to 90 ms after the launch is judged as the launch's press.
- **A jump that does nothing scores nothing.** The timing of a press and of a landing is paid only when that air caught a ring, cleared a rock or landed on a rail. Otherwise jumping on every beat over open water would out-score playing the course. Timing is judged on a grid of `jumpBeats` beats.
- **Flow rests at its starting level, 0.3, where the multiplier is ×1 and the music is clear.** Above rest it sets a whole-number multiplier, `1 + min(7, floor(8 × (flow − 0.3) / 0.7))`: the flow above rest is split into eight equal bands, one for each multiplier, so ×8 holds from a flow of about 0.91 up and not only at exactly 1, which the drain would take away between pickups. Flow drains back toward rest at 0.015 a second, so a multiplier is kept up by playing and not banked: riding the middle lane without steering stays near ×1, and on the fixture course the bot is at ×3 after 15 seconds, ×6 after 30, reaches ×8 at 33 seconds and holds it to the end. Below rest (after hits) flow does not recover by itself, the multiplier stays ×1 and the music muffles. A hit also starts one second in which nothing else can hit.
- Sizes the table does not list (collision widths, the height that clears a rock, the heights that catch a ring, how high a droplet can be reached) are in `tuning.ts` as first values.

## Consequences

The values below are starting points, not measurements; they were expected to change through tuning on a real phone.
