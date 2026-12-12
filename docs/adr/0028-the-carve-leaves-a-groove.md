# 28. The carve leaves a groove

- Status: accepted, 2026-12-11
- Date: 2026-12-11
- Amends: [ADR 13](0013-free-ride.md) (what the rider leaves behind), [ADR 14](0014-terrain-from-music.md) (the surface answers the rider)

## Context

The wake ADR 13 describes is a pale foam that widens and is gone within 0.7 s, before it reaches the camera. Riding on a phone, a carve across a flat stretch felt like skating over the top of the water. The wish is a ski in snow: the line the rider cut stays for a while behind them, so a long carve across a plain ribbon is something to look at as well as to feel.

## Decision

- **A groove** is drawn along the record of where the rider was on the surface: a dark, narrow strip lying in the surface, with the foam wake (kept as it was) lying over it, so the cut has a pale lip and an ink floor. It narrows and fades with song time since it was cut, and is gone after about 2.4 s of travel, so it reaches well past the camera's near edge and then lets go.
- **The record is longer**: 3 s, not 1.4 s. The streamer and the foam keep their old lengths in seconds.
- **No new draw call, no allocation per frame, no new simulation state.** The groove is a third strip in the wake's one mesh, written from the same record each frame. It is for drawing only; the simulation knows nothing of it (ADR 13), and a frame stays a function of course, song time and the ride up to then.
- **Air breaks it.** The groove is cut only while the rider is on the surface; a jump leaves a gap and the groove resumes at the landing.

## Consequences

- Rides, goldens and the autopilot are unchanged.
- Spray and sparks walk the same record, so they see 3 s of it; each keeps its own age limits.
