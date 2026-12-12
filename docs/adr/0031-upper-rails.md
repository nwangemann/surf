# 31. Upper rails: an instrument on two levels

- Status: accepted, 2026-12-11. Amended by [ADR 32](0032-enhanced-terrain.md): in the Enhanced ride a ledge lies under an upper rail, on another ribbon. Amended by [ADR 33](0033-bigger-rails.md): a rail is caught more easily, pulls a rider near it, is drawn thicker, and in Enhanced stands 2 to 10 m up, and (its 2026-12-12 amendment) is drawn in metal.
- Date: 2026-12-11
- Amends: [ADR 14](0014-terrain-from-music.md) (an instrument can have a second level, shaped by its ribbon), [ADR 17](0017-named-grabs-and-edge-slides.md) (a slide can be on an upper rail), [ADR 25](0025-the-grind-look.md) (how an upper rail is drawn), [ADR 29](0029-downhill-extreme.md) and [ADR 30](0030-downhill-is-the-default.md) (the downhill ride's lifts leave room after a launch)

## Context

Grinds happen on a ribbon's own edge where it falls at least half a metre (ADR 17), and on ledges laid for them (ADR 26). The downhill ride replaces a course's lifts with its own (ADR 29), so it has no ledges: its grinds come only where a ribbon's edge happens to fall. The maintainer asked for rails to grind in mid air, and then said how: rails should often follow launches, and be a second level of an instrument, above its ribbon and at the same time as it, made of a grind surface rather than a filled ribbon. They float, with nothing holding them up, a pop up through one from below is fine, and they belong on every ride.

## Decision

### What an upper rail is

- **An instrument's second level.** After a launch, one instrument's ribbon gets an upper rail: a single round grind surface down the ribbon's middle, `upperGap` (2 m) above the ribbon's top. It follows the ribbon's line across and its height, swells and breathing included, so the ribbon never rises into it. It rises out of the ribbon over its first `upperEase` metres and sinks back into it over its last, so it reads as the instrument lifting to a second level, not as a bar appearing.
- _Revised while building, 2026-12-12._ A rail that followed its ribbon's breathing moved up to 0.3 m between frames, bounced a grinding rider and drew as a wavy line. Where it stands fully up it now holds a steady height: `upperGap` above its ribbon's middle with the ribbon's breath held at one value for the whole rail, the middle of how that ribbon breathes from when the rider comes within `breatheReach` of the rail to the rail's end (worked out once, when the rail is placed). It still follows the ribbon's swells and turns, but the breathing no longer moves it: it moves the ribbon a little nearer and further under the rail instead, so the gap under the rider is 2 m give or take that breathing (about 1.4 to 2.6 m on Rush, 1.1 to 2.7 m on Sunrise's loudest ribbons) and never closes. Over its ends the rail eases from that height down to the ribbon's top as it is at that moment, so a grind that reaches the end sets the rider on the ribbon. Holding it above the breathing at its fullest instead kept the gap from ever going under 2 m, but stood the rail up to about 3 m higher than planned over a quiet ribbon.
- **The single surface is the first look.** The other look the maintainer offered, two rails along the ribbon's outer edges with open air between them, is left for later. The ride's rule for the single surface is the one place that would change: two rails are two lines to catch instead of one, with the gap between falling through to the ribbon. It is a contained change.
- **Floating.** Nothing holds it up: no posts, struts or arches. Its height is read from a soft shadow line it lays on its ribbon's top straight under it, and from its ends rising out of the ribbon.
- **In the path's frame.** Like everything the ride simulates, an upper rail is placed along and across the path, so it descends with the downhill pitch and banks with the turns. Forward speed stays the song's (ADR 4): a grind is never faster or slower than the ride.

### Where and when

- **After launches.** The downhill ride (`src/core/downhill.ts`) marks the stretch after a launch for an upper rail: after every launch in a section of tier 1 or more, and after every second launch in tier 0. Such a phrase keeps its launch and no kicker or jump, so the rail has room.
- **From the launch's landing side to the next lip.** A rail starts where the launch's landing side has fallen back to the ribbon (halfway through the launch's air, while the rider is still high above), so a rider who does nothing in the air comes down onto it. It climbs the next launch's run-up with the ribbon, still `upperGap` above it, and sinks into the ramp to end a quarter of a bar before that launch's lip: a rider who grinds it to the end is set down on the ramp and thrown by the next launch as ever. A stretch shorter than a bar gets no rail, and the song's last launch has none. Nothing moves to the beat (ADR 15).
- _Revised while building, 2026-12-11._ The rail first ended on a bar line half a bar before the next lift's rise. A launch's air takes about two of a phrase's four bars and the next run-up the fourth, so that left under a bar, and after the big launches of loud sections at a fast tempo a rider who does nothing came down after the rail had ended.
- **Which instrument.** The loudest ribbon that is risen along the whole stretch, giving way to the next loudest when it carried the last rail, so the rails move between instruments. That ribbon is the rail's voice.
- **Derived on load.** The stretches are part of the downhill ride made on load; the ribbon is picked when the ride is prepared, from its surfaces. Nothing new is stored in a built ride, and the course format and its version are unchanged. A frame is still a function of course, song time and state (ADR 7).

### Riding it

- **Catch.** As ADR 17's edge catch, with the rail's line for the edge: clear of the surface, coming down, within `slideCatch` across of the rail, moving across slower than `slideAcross`, after an air that rose at least `slideAbove` above it, crossing down through its height. A pop from the ribbon below reaches it. If both an upper rail and an edge could catch, the upper rail does. The catch is a landing: it tells the landing and the air's tricks, and takes the heading from a free settle (ADR 20).
- **From below.** Rising up through a rail passes through it. A rider who rose through it and comes down onto it is caught.
- **Hold.** Held on the rail's line at its height; the thumb's carve does not steer and nothing pushes. The board turns a quarter and takes ADR 25's grind pose. There is no beat limit (ADR 25).
- **Leave.** A carve either way by `slideLet` past the catch's carve steps off that side and falls to the ribbon below; a pop leaves into a new air; at the rail's end the rider sinks with it onto the ribbon. Every leave into the air has its peak at the rail's height, so an edge below can still catch the fall. The slide is told as a trick at its end, as ADR 17's is.
- **The autopilot** makes for a rail's ribbon in the seconds before the launch it follows, steers in the launch's air towards the rail when a copy of the ride says it can catch it (across fast, then down to the catch's speed), holds still on it, and rides it to its end. It draws nothing from its random numbers for it.

### How it answers

- **Look.** In the ribbon's light with ADR 25's bright stripe and ink, running hot under the rider, with its shadow line on the ribbon below. Sparks and the contact flare are thrown from the rail. _As built:_ the ink lies on the bar's sides and underside rather than on its outline as seen, because a rail seen from behind along its length is outline everywhere and drew as a dark line; the sparks fly off both sides of the round bar; while the rail is ground, the ribbon below it does not glow as if touched.
- **Sound and touch.** The catch taps as a slide's does. The slide's hiss plays while it lasts, and its end plays ADR 16's run of notes.
- _Revised while building, 2026-12-12._ The rail sounds as metal, not water. Its catch is still a landing, with the landing's note in the rail's voice and the same taps in the hand, but it clinks in place of the splash: a short burst of noise through three unevenly spaced narrow bands (about 2.35, 3.79 and 6.12 kHz), as a struck bar rings. While it is ground, the same bands run a metallic hiss in place of the edge's, as loud as a full carve's, and the song's root is held in the rail's instrument's register and voice (its shape, little of its octave), quieter than a landing's note, coming in and going over about a tenth of a second. Its end plays ADR 16's run of notes as a slide's does, up to four. The ride tells a rail's catch apart by the side it gives the catch, ±2 in place of ±1, so nothing new is kept in the state. Under less motion a rail throws a third of an edge's sparks along its length, since a grind on it lasts seconds; the catch's burst stays as an edge's.

## Consequences

- Downhill rides have grinds laid on purpose again, and a launch's landing becomes a choice between the ribbon and the rail above it.
- A phrase with a rail has no kicker or jump, one or two lifts fewer. Launches are all kept.
- The state's hash covers the upper rail, so a recorded hash of a downhill ride that grinds one differs from before.
- A rail holds still while its ribbon breathes under it, so the gap below a grinding rider changes by up to about a metre over a loud passage.
