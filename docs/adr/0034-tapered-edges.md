# 34. Tapered ribbon edges, a trial

- Status: accepted as a trial, 2026-12-12. Off by default.
- Date: 2026-12-12
- Amends, while the trial is on: [ADR 14](0014-terrain-from-music.md) (a ribbon's side), [ADR 17](0017-named-grabs-and-edge-slides.md) (edge slides), [ADR 18](0018-shelves-between-ribbons.md) (what a shelf meets), [ADR 26](0026-baseline-terrain.md), [ADR 32](0032-enhanced-terrain.md) and [ADR 33](0033-bigger-rails.md) (a ledge's sides)

## Context

A ribbon's top ends at its edge, and its side falls over `skirt` (0.8 m) to the shelf or the sea beside it (ADR 14, ADR 18): the world is one height everywhere, but at every edge it steps. The maintainer asked to try ribbons whose edges taper down to meet the surface beside them, so the world reads and rides as one continuous surface, accepting steep angles where the two meet and a ribbon whose height changes from its middle to its edges.

## Decision

- **A switch.** `edgeTaper` in `rideTuning.ts`, a share of each ribbon's half-width, 0 (off) by default. `?taper=1` turns it on at 0.4 for a ride opened by that address, and for every ride picked from a list opened by it; `?taper=<share>` sets the share (up to 0.9). The tuning panel (`?tune=1`) changes it live.
- **The taper.** Over the outer `edgeTaper` of its half-width, a ribbon's height eases (a smoothstep) from its full height down to the sea, reaching it at the edge. Nothing stands outside the edge: the skirt is gone. Everything else about the ribbon (its shape, its cross-section, its breathing, its bank) is scaled by the taper the same way the skirt scaled it.
- **One surface.** The world's height is still the highest of the floor and every ribbon at a place. The tapered ribbon and the floor are each continuous, so the world is too: where the ribbon's taper falls through the shelf, there is a crease, steep where the ribbon is tall and the taper short.
- **Shelves (ADR 18) stay** where they are, one pop below the edge the ribbon would have had. The tapered side meets the shelf about a third of the way down; the shelf is the ground between ribbons and outside them, as before.
- **Edge slides (ADR 17) need a drop, and a tapered edge has none.** At the edge line the shelf is higher than the ribbon, so the ride does not catch a rider there, and no rail line is drawn. This is true of a ledge's sides as well (ADR 26, 32, 33): a ledge tapers like its ribbon and is ridden up and over rather than ground. Upper rails (ADR 31) are unchanged and are the grind of the trial.
- **Off, nothing changes.** With `edgeTaper` 0 every height is the same arithmetic as before, so every ride, its hash and the golden rides are unchanged.

## Considered

- **Tapering to the shelf's height rather than the sea's.** Would meet the shelf without a crease, but the shelf depends on the ribbons on both sides, so a ribbon's height would depend on its neighbours: a much larger change to the surface for a trial.
- **Keeping ledges hard-edged.** Ledges are part of their ribbon's shape along the path; keeping their sides apart from the taper would need the ledge kept as a separate profile. Left for after the trial, if it stays.

## Consequences

- With the taper on, edge slides happen only on edges where the taper is too short to lose the drop, which in practice is nowhere; the autopilot's crossings and climbs, written for stepped edges, still ride every pack song to the end (see As built).
- The ribbon's drawn sheet has three columns over the outer 40 % of its half-width, so a taper of 0.4 is drawn with them; a shorter one is drawn more coarsely.

## As built

- The floor under a fully risen ribbon used to end at its edge, hidden by the skirt; a taper left that step showing. With the taper on, a shelf ramps down under the taper over the same share of the half-width (`shelfShare`), so the shelf goes down as the ribbon comes up and the two meet in a crease.
- The autopilot rides all ten pack songs to the end at intensity 2 with a taper of 0.4, Normal and Enhanced, aloft 73 to 93 % of the time and still grinding upper rails; on the fixture ride it is never caught on an edge.
- Drawn, a tapered ribbon reads as a rounded bank whose sides run into the shelves, with no rail line along its edges.
