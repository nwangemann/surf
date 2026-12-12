# 17. Named grabs and edge slides

- Status: accepted. Amended by [ADR 33](0033-bigger-rails.md): the edge catch is wider.
- Date: 2026-12-10
- Amends: [ADR 13](0013-free-ride.md), [ADR 16](0016-tricks.md)
- Amended by: [ADR 25](0025-the-grind-look.md) (how a slide and a slidable edge are drawn), [ADR 26](0026-baseline-terrain.md) (ledges lay edges on purpose), [ADR 31](0031-upper-rails.md) (a slide can be on an upper rail)

## Context

After the tricks of ADR 16 the maintainer asked for two more: grabs that differ by which way the thumb moves while the pop is held, and slides along a ribbon's edge, like a rail. ADR 16 still holds: no score, no words or numbers on screen, and the world answers instead. A slide changes the ride's physics (`src/core/ride.ts`), which ADR 13 describes, so it is decided here before the code.

## Decision

### Named grabs

- **Which grab is the way the holding finger moves.** The grab is the pop held in the air (ADR 16), by a second finger on a phone. Holding still is the middle grab, as before. Moving the holding finger more than a few pixels picks a grab by the way it moved, the larger of across and up or down: up grabs the nose, down the tail, left and right the two sides. Moving it again another way changes the grab. At a desk, arrow keys pressed while Space is held pick the grab the same way, and do not carve, pop or dive.
- **The ride knows the grab.** A new `grab` intent carries the way. The ride keeps which grab is held and for how long, so that the landing can count it. Before, a grab was drawing only.
- **A grab counts once it is held.** A grab held clear of the surface for `grabHold` seconds (0.2) tells the ride's happenings (`RIDE_FX.grab`, with the way) and becomes a move of the air: each different grab of one air is a move, so a clean landing's run of notes (ADR 16) climbs one note further for each. The same grab twice in one air is one move.
- **The world answers a grab.** When a grab counts, the game sounds one soft note of the song's pentatonic scale, a different note for each way, in the ribbon's voice. Nothing is shown.
- **How each looks.** The middle grab tweaks the board under the figure, as before. The nose and tail grabs tip the board's nose or tail up towards the hand; the side grabs roll the board further to that side. Drawing only (`riderPose.ts`, `render/rider.ts`).
- **The autopilot** picks a grab when it holds a pop to float, by the step it pops at: no draw from its random numbers, so its rides are unchanged.

### Edge slides

- **A slide is caught from the air.** A rider coming down, after an air that rose at least `slideAbove` (0.3 m) above the edge, moving across slower than `slideAcross` (3 m/s), within `slideCatch` metres across (0.45) of a ribbon's edge, where that ribbon is the top surface and its side falls at least `slideDrop` (0.5 m) to what is beyond, is caught on the edge as they come down through its height (to `slideBelow`, 0.3 m, under it) instead of landing beside it or on it. The catch is a landing: it tells the landing and any trick of the air, as a landing does. The rise above the edge keeps a rider who carves off an edge from being caught on it as they leave; the slow sideways speed keeps a hop across onto a terrace a landing on its top.
- **On the edge.** The rider is held on the ribbon's edge line, `centre ± half` of the ribbon where they are along the path, and its height there: the edge moves across and up and down with the ribbon and the rider with it. The thumb's carve does not steer, and neither the slope nor the side pushes. The board turns a quarter across the edge, as on a rail. Forward motion is still the song's, so a slide is never faster or slower than the ride.
- **Off the edge.** A slide ends when:
  - the thumb carves away from the ribbon, by `slideLet` (0.5 of a full carve) more than it asked for when caught: the rider drops off the outside of the edge, moving away from it;
  - the thumb carves in towards the ribbon by as much: the rider steps onto the ribbon's top;
  - a pop: the rider pops off the edge, as off any surface, and the air that follows may hold its own tricks;
  - the edge goes: the ribbon sinks to the sea, its side no longer falls `slideDrop`, or another ribbon covers it;
  - `slideBeats` beats (8) have passed: the rider steps onto the top, so a slide is a moment and not the song;
  - the edge falls away faster than the rider falls: they leave it into the air, as they leave any surface.
    The board straightens when the slide ends.
- **The world answers a slide.** Its catch taps the hand lightly (`RIDE_FX.slide`). While it lasts the edge hisses as loudly as a full carve, and the glow under the rider stretches along the edge. When it ends the ride tells a trick of one move for the slide and one more for each two beats of it, and the game answers with the run of notes of ADR 16.
- **The autopilot** plans with the ride itself, so it slides wherever its airs happen to come down on an edge. It does not seek edges out. Caught, it keeps its thumb still, so the slide runs out onto the top: a carve drifting by itself would end it off the outside, where a narrow gap between two risen ribbons can hold a rider who has no room to run up either side.

## Consequences

- The ride's state has more numbers (the grab, the slide), and the state hash covers them. Recorded intent logs from before still replay, since a log with no `grab` intent gives the middle grab, but a ride whose air came down near an edge now slides there, so a hash recorded before this change can differ.
- A near miss of a ribbon's edge from the air is now caught on the edge rather than lost to the sea below: slides make edges forgiving as well as playful.
- The catch of 0.45 m, the carve away and in, and a slide of up to 8 beats are starting values, not yet tuned on a phone.
- A grab chosen by the second finger still floats the rider as a held pop does (ADR 13): the two are one gesture.
