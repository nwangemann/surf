# 26. A baseline of fun in every ride

- Status: accepted, 2026-12-11. Amended by [ADR 32](0032-enhanced-terrain.md): its ledges reach the player, under the upper rails, in the Enhanced ride.
- Date: 2026-12-11
- Amends: [ADR 21](0021-ramps-and-big-air.md) (ramps no longer come only from the song), [ADR 14](0014-terrain-from-music.md) (a ribbon may carry a shape the song did not ask for), [ADR 17](0017-named-grabs-and-edge-slides.md) (edges to slide are laid on purpose as well as found)

## Context

ADR 21's ramps stand where the music is loud: a launch at a drop, a kicker where a section rises, a kicker on a phrase's strongest drum hit. A song with no drop and no strong drums gives none of them. Sundown Swell and Watercolor Wander ride as long, smooth stretches with nothing to jump and nothing to slide. The maintainer asked for a baseline of fun in every ride: big jumps, grinds, jumps into grinds, a steady density of things to do, accepting that this loosens the tie between the song and the terrain that ADR 21 and "shaped by its sound" set.

## Decision

The song still shapes everything it can. The baseline fills what the song leaves empty, and gives way to it.

### Two new kinds of lift

- **A jump** (`kind: 'jump'`). The world-wide lift of a kicker, taller: `jumpHeight` (2 m), over a bar of run-in, falling back over half a bar. Air off it is a pop's (`airGravity`), like a section's kicker, so a rider who does nothing flies about 2 s and a popped jump is a long air. It needs no new rule in the ride: it is a kicker with a different height.
- **A ledge** (`kind: 'ledge'`). A raised stretch on one ribbon: its shape rises `ledgeHeight` (0.9 m, above the `slideDrop` of 0.5) over `ledgeRun` metres, holds for eight beats (the longest a slide lasts), and falls the same way. Its sides are the edges ADR 17 catches a rider on and ADR 25 draws as rails, so a ledge is a grind laid where the song's own shapes leave none. It carries the index of its ribbon. Only that ribbon rises; the others are as the song made them.

### Where they go

- **On the song's grid.** Every baseline lift stands on a bar line: a jump's lip on the first beat of a bar that starts a phrase's second half or a phrase (never off the grid), a ledge starting on a bar line, `ledgeAfter` (2) bars after the jump it follows. Nothing moves to the beat (ADR 15): they are shapes laid along the path, seen coming, as the song's own ramps are.
- **A steady density.** Walking the song bar by bar, a baseline lift is added wherever the last interaction point (any lift, or a ledge) is more than `fillGap` seconds behind (12 s at the middle intensity, 16 s at the lowest, 9 s at the highest), so no stretch of a ride is without one. A jump is followed within a few seconds by a ledge on the ribbon loudest there, so that a jump's landing can be a grind; the two alternate.
- **Yielding to the song.** A baseline lift is never placed within `liftClear` bars of a song lift's lip, through a launch's landing, or in the song's first two bars. The song's launches, kickers and drum kickers are placed first and never moved or dropped for a baseline lift. Every song lift counts as an interaction point, so a song that already has them (a drop-heavy song) gets few baseline ones.
- **The least density** is the measured floor: `pack:report` lists interaction points a minute for each song and intensity (every lift, and every ledge), and the generator's `fillGap` is chosen so that every pack song at every intensity meets at least `fillFloor` (4 a minute at the middle intensity).

### Limits

Every baseline lift keeps the limits every surface keeps (slope, bend, ADR 14's characters' rule that a rider who does nothing is not thrown off the smooth ribbons, apart from a jump), and `checkRide` reads them as it reads the song's lifts. A ledge needs a ribbon that exists for its whole length, and is not placed over a ribbon's rise from the sea.

## Considered

- **Letting jumps pick their own heights by the song's loudness.** Defeats the baseline: a mellow song would still get the small ones.
- **A launch-sized baseline jump.** A launch's drop is the song's biggest moment (ADR 21); a baseline of them would dilute it, and each has a gravity of its own to hold.
- **Rails by themselves, with no ledge.** Grindable edges exist only where the song's ribbons fall away; on mellow songs few do.

## Consequences

- A ride is no longer entirely the song's picture. Where a mellow song has a jump or ledge, the terrain is there for the ride, not because the music got loud. The song's own ramps keep their place and size.
- Rides gain lifts and shapes, so golden rides and built rides are rebuilt; the course's version stays 2, as a ride without baseline lifts is still valid.
- `checkRide`, the ride and the autopilot treat a jump as a kicker; a ledge is surface shape, so the ride needs nothing for it beyond what ADR 17 has.
