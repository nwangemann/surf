# 24. A pop's length follows the tempo smoothly

- Status: accepted 2026-12-11, after the maintainer rode the pack on a phone
- Date: 2026-12-10
- Amends: [ADR 5](0005-data-contracts.md) (`jumpBeats` is a number, not a whole or half beat), [ADR 13](0013-free-ride.md), [ADR 16](0016-tricks.md), [ADR 21](0021-ramps-and-big-air.md) (gravity follows the tempo with no cliffs; launches hold their shape past the lip)

## Context

`jumpBeatsFor` chose half a beat, one beat or two so that a pop on the flat lasted 0.38 to 0.62 s, and gravity followed from it (8 × 0.8 m ÷ pop²). That put cliffs in gravity: it fell almost four times at 90 BPM and again at 180, and 70 to 89 BPM was as heavy as 140 to 179. Over 55 m/s² at 88 to 90 and 176 to 180 BPM, a launch's own gravity fell under the check's floor and the ride failed. Since ADR 16's amendment a popped air falls under 0.65 of gravity and no longer lands on the beat, so the reason to snap the pop to a beat multiple is mostly gone.

Trial rides from 80 to 204 BPM (750, both synthetic songs, three intensities) found two more faults that had looked like tempo faults: past a launch's lip the shape under the rider kept climbing when the bass entered there, so the surface caught the rider in two steps; and above about 196 BPM a ribbon's rise, counted in bars, took less than the 1.2 s the check wants.

## Decision

- **A pop on the flat lasts `0.5 × (beat ÷ 0.5 s)^0.35` seconds:** half a second at 120 BPM, a little shorter for a faster song, with no steps. `jumpBeats` is that time in beats.
- Gravity, from the same formula as before: 18.6 m/s² at 76 BPM, 21.2 at 92, 22.5 at 100 (was 17.8), 28.5 at 140 (was 34.8), 33.2 at 174 (was 53.8).
- **Past a launch's lip a ribbon's shape climbs no faster than its run-in** for as long as the lift takes to turn over, then eases back to itself.
- **A ribbon's rise takes at least 1.5 s** (`riseSeconds`), as well as its bars.

## As built

Built as decided. In December 2026 both old songs were re-tempoed to 76, 165, 174 and 180 BPM, rendered and compiled at the three intensities: all 24 rides pass `checkRide`, as do the three pack songs at 96, 104 and 174 BPM. In December 2026 the maintainer rode the pack on a phone and found the jumps right.

## Consequences

- The two old songs ride differently in the air: lighter at 140 BPM, heavier at 100. The fixture and golden rides are rebuilt once.
- With the three fixes together every one of the 750 trial rides passes `checkRide`.
- To go back: `popSecondsFor` in `src/core/tuning.ts`, then rebuild the fixture and golden rides.
