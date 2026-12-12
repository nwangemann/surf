# 33. Bigger rails: easier to catch, easier to see, and higher in Enhanced

- Status: accepted, 2026-12-12. Amended on 2026-12-12 (below): an upper rail is drawn in metal, not in its ribbon's light.
- Date: 2026-12-12
- Amends: [ADR 17](0017-named-grabs-and-edge-slides.md) (the edge catch is wider), [ADR 31](0031-upper-rails.md) (an upper rail is caught more easily, pulls a rider coming down near it, is drawn thicker and brighter, and in the Enhanced ride stands at one of several heights), [ADR 32](0032-enhanced-terrain.md) (Enhanced ledges are taller, and its rails higher)

## Context

Ridden on a phone in the Enhanced ride, the rails and ledges were too small a target: a rider had to come down within 0.45 m across of a rail, moving across slower than 3 m/s, so most tries passed beside it or through it. They were also hard to see coming, a thin bar with a faint line under it, and every rail floated the same 2 m up, so they all felt alike. The maintainer asked for rails and ledges that are larger targets, more obvious and easier to land on, in both rides, and in the Enhanced ride for rails much higher in the air and at a variety of heights, some two, three and five times today's.

## Decision

### An easier catch, in both rides

- **A wider catch line on an upper rail.** A rider coming down is caught within `railCatch` 1 m across of the rail's line (was 0.45), moving across up to `railAcross` 6 m/s (was 3), and down to `railBelow` 0.5 m under its height in one step (was 0.3). The catch still sets them on the line, so a wider catch looks like the rail drawing them in.
- **A pull towards the rail.** A rider in the air, falling, within `railPull` 2.5 m across of a rail and no more than `railPullAbove` 6 m above it, is pulled across towards its line at up to `railPullRate` 16 m/s², towards a speed that would close the gap in a third of a second (`railPullGain` 3), so it never carries them past the line. A thumb asking the air away from the rail faster than `railPullAway` 1 m/s turns the pull off, so a rider who means to miss it misses it, and a rider moving away from the line, as one who stepped off it is, is caught only within the edge's `slideCatch`, so stepping off a rail is not undone by the wider catch. It is a pull on the sideways speed only: forward motion is still the song's (ADR 4), and nothing moves to the beat (ADR 15).
- **A wider edge catch.** Every edge slide (ADR 17), a ledge's sides included, is caught within `slideCatch` 0.6 m across (was 0.45), moving across up to `slideAcross` 4 m/s (was 3). Edges get no pull: a ribbon's edge is everywhere, and a pull there would take riders who only meant to land on the ribbon.
- The numbers are in `rideTuning.ts` and easy to change.

### Easier to see, in both rides

- **The rail is thicker and brighter.** Its radius goes from 0.13 to 0.22 m, and its bright stripe is lit more, so it stands out from the ribbon it floats over.
- **Its shadow is wider and darker.** The line it lays on its ribbon goes from 0.55 to 0.9 m each side, and darker at its middle, so the rail's height reads from further off.
- **A ledge's lip is marked.** A raised ledge draws a light line along each top edge, in the ribbon's light, so its sides read as something to grind.
- _As built, 2026-12-12._ A ledge's sides already carry ADR 25's rail line, a bar of the ribbon's light along a grindable edge, so the lip is that line drawn wider (0.11 m against 0.08) on every grindable edge, ledges' included, rather than a second line. The upper rail's stripe covers more of its top and its body is lit more. Seen from below, as a 10 m rail is from a ribbon, a rail shows its inked underside: a dark line against the sky.

### Higher, varied rails in the Enhanced ride

- **Four heights.** In Enhanced each upper rail stands at one of four heights: once, twice, three or five times `upperGap`, so 2, 4, 6 or 10 m above its ribbon. Normal's rails stay at 2 m.
- **Picked from the song.** The louder the section, the higher the rails: a rail in a section of tier 0 alternates between 2 and 4 m, tier 1 between 4 and 6 m, tier 2 and up between 6 and 10 m, each alternating by the rail's place in the ride. No random numbers, so the same song always gives the same heights.
- **It climbs to its height.** A rail rises out of its ribbon as steeply as today's does, so the rise takes `upperEase` 8 m for each 2 m of height: 8, 16, 24 or 40 m. The rise and the sink at the end together take at most `upperEaseShare` 0.8 of the rail's length; a rail too short for its height takes the tallest that fits. A rider coming down from the launch meets a tall rail on its climb and grinds it up, so even a 10 m rail is reached without a taller launch.
- **Taller ledges.** An Enhanced ledge rises `ledgeHeight` 1.5 m (was 1.2), so its sides stand clear of the ribbons beside it.

## Considered

- **Taller launches before tall rails.** Would reach a 10 m rail from above, but a launch is the song's (ADR 21): its air is set from the phrase. A rail that climbs keeps the launches as they are.
- **Thicker rails with the same catch.** Easier to see, but no easier to land: the maintainer asked for both.
- **A pull on every edge.** See above: it would take riders who meant to land on the ribbon.
- **Random heights.** No `Math.random` in game code, and a height tied to the song's loudness reads as part of the music.

## Consequences

- The state's hash covers the catch, so a recorded hash of a ride that grinds changes.
- In Enhanced a rider can grind 10 m above the ribbon; the camera follows the rider up, as in a launch.
- In a fast song a rail is short, so its tall heights may fall back to lower ones. Measured on the built rides at intensity 2 (Normal-length rails, Enhanced heights):

  | Song             | Rails | 2 m | 4 m | 6 m | 10 m |
  | ---------------- | ----: | --: | --: | --: | ---: |
  | Sunset           |    17 |   0 |   3 |   8 |    6 |
  | Watercolor       |    12 |   0 |   4 |   5 |    3 |
  | Petal Parade     |    17 |   0 |   3 |   7 |    7 |
  | Western Waltz    |    15 |   1 |   5 |   6 |    3 |
  | Blues            |    16 |   1 |   2 |   7 |    6 |
  | Jacuzzi Slow Jam |     9 |   0 |   1 |   5 |    3 |
  | Euphoric         |    19 |   0 |   7 |   9 |    3 |
  | Hyperpop         |    21 |   2 |   1 |  18 |    0 |
  | Liquid           |    25 |   0 |   6 |  19 |    0 |
  | Drum and bass    |    29 |   0 |   5 |  24 |    0 |
  | Sunrise          |     9 |   1 |   1 |   4 |    3 |
  | Rush             |     9 |   1 |   2 |   5 |    1 |

  The fast songs (Hyperpop, Liquid, Drum and bass) have rails too short for 10 m, which fall back to 6 m. Rails at 2 m are rare: a quiet section has a rail after every other launch only, and the alternation counts every rail of the ride. The autopilot still rides every pack song to the end at every intensity, and grinds about as many rails as on rails all at 2 m (457 against 475 over the 36 rides), 10 m ones included.

## Amendment: upper rails in metal

- Date: 2026-12-12
- Amends how an upper rail is coloured (ADR 31's "Look", and "The rail is thicker and brighter" above).

### Context

Drawn in its ribbon's light, an upper rail is the same colour as the ribbon it floats over and as every other part of that instrument: from behind it read as a bright line on its own ribbon rather than as a thing apart. The maintainer asked for rails in a colour different from the ribbons.

### Decision

- **Metal.** An upper rail is polished steel, near white, in every theme: a pale body, a white stripe along its top, a sharp highlight where the sun catches it, and a dark steel underside in place of the ribbon's ink. No ribbon is drawn in a grey this light, so it reads apart from every ribbon whatever the instrument.
- **Tinted by the world, not by the instrument.** Its upper half reflects the world's far colour (the horizon the fog fades to), a little, so it sits in the theme's light without taking any instrument's colour. Which instrument a rail belongs to still reads from where it is: over its ribbon, rising out of it and laying its shadow on it.
- **Hot in white.** Under the rider it runs white-hot, with only a hint of its ribbon's light, like the sparks it throws.
- Unchanged: its shape, thickness and shadow line, and the rail line along a grindable ribbon or ledge edge, which stays in the ribbon's light (it is part of the ribbon).

### Considered

- **A rail colour for each theme.** A colour picked against eleven themes' ribbons would need picking again for every new theme and still risks matching an instrument; metal reads apart by not being a colour.
