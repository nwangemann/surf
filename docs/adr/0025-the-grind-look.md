# 25. The grind look

- Status: accepted 2026-12-11; built 2026-12-11
- Date: 2026-12-11
- Amended by: [ADR 31](0031-upper-rails.md) (how an upper rail is drawn)
- Amends: [ADR 9](0009-look.md), [ADR 17](0017-named-grabs-and-edge-slides.md) (how an edge slide is shown; amended 2026-12-11 for how long one is held, see "Held grinds")

## Context

After riding the sample pack on a phone the maintainer asked for grinds (ADR 17's edge slides) to read better: grindable edges highlighted more obviously, sparks that answer while grinding, a clear point of contact, and a stylised lean of the board and figure along the edge. Until now an edge looked the same whether it could be slid or not, and a slide showed only as the glow under the rider stretching along the edge and the board turned a quarter.

## Decision

Drawing only: the ride's physics, its state and its hash do not change.

- **Rails.** Every ribbon edge a rider could be caught on is drawn as a rail along its corner: a bar in the ribbon's own light with a bright stripe down it, inked on both sides, with the edge's foam held back from it. `railAt` in `src/core/surface.ts` gives how grindable an edge is from the catch's own test (the ribbon is the top at its edge and its side falls at least `slideDrop`); the rail fades out as the fall shrinks to `RAIL_FADE` (0.6) of that, so it never flickers on and off. Under the rider's light the rail runs hot.
- **Sparks and contact.** While sliding, sparks are thrown back and outward off the contact point, more and further the harder the thumb leans against the edge, with a burst at the catch; a bright flare marks the contact point. They are read from the trail, so a frame stays a function of the ride. Fewer and shorter under less motion. Nothing in them moves to the beat (ADR 15). A catch onto the edge and the slide along it throw no water spray: sparks take its place.
- **The grind pose.** On the edge the board tips down over the drop and the figure crouches and leans in towards the ribbon, eased in from the catch and back out over a tenth of a second when the slide ends (read from the slide's catch and the trick told at its end), so the rider never snaps upright in one frame.

## Consequences

- An edge that can be slid is seen ahead, so a slide can be aimed for rather than found by chance.
- Rails cost two surface samples per ribbon row, kept for every row beyond the breathing reach of the rider and worked out again only near the rider, measured against ADR 9's budget.
- How the rails, sparks and lean read on a real phone has not been tried.

## Held grinds

- Date: 2026-12-11

On a phone a grind was often lost without the rider asking: the edge's side, which the catch needs to fall `slideDrop` (0.5 m), rose and fell with the surface's own movement, and the first step it fell short ended the slide; eight beats ended it too. A grind should end only when the rider ends it.

- **Hysteresis.** A slide is caught where the side falls at least `slideDrop`, and kept while it falls at least `slideKeep` (0.4) of that, 0.2 m. Surface movement of the size of the ribbon's own ripple no longer lets go. The rail's fade (`RAIL_FADE`, 0.6) is unchanged: it still tells where a grind can be caught.
- **Magnetic.** The beat limit goes: `slideBeats` is raised to 64, so in practice a slide ends only when the rider swipes away (off the outside) or in (onto the top), pops, or the edge itself goes (the ribbon sinks, its side no longer falls the kept amount, or another ribbon covers it). A ledge (ADR 26) still lasts its eight beats, because the edge goes with it.
- Unchanged: the catch, the swipe-off and swipe-in distance (`slideLet`), the pop-off, the look and sound of a grind. The autopilot, which does not grind on the pack's rides, steps onto the top after eight beats as before.

Consequences: a grind that starts is as long as the edge is; the ride state's hash changes only on a ride that slides.
