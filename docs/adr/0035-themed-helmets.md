# 35. Themed helmets

- Status: accepted
- Date: 2026-12-12
- Amends: [ADR 13](0013-free-ride.md) (what the rider wears)

## Context

The rider wears a colour and stands on a board the player picks (ADR 13), but nothing about the figure answers the world it rides in. A theme (ADR 23) already dresses the sky, the sea and the ribbons for each song. A helmet chosen by the theme gives the rider a small piece of the same world: a cowboy hat on the plains of Western Waltz, cartoon cat ears in Hyperpop's candy world. Some players will want the bare head they had before.

## Decision

- **A helmet per theme, with a default.** `helmetFor(themeId)` in `src/core/helmet.ts` maps a theme's id to a helmet; a theme with no helmet of its own gets `default`, a rounded skate helmet.
  - `high-noon` (Western Waltz): `cowboy`, a hat with a wide, upturned brim and a dented crown.
  - `candy` (Hyperpop): `cat-ears`, the default helmet with two tall pointed ears and pale insides, cartoon-sized.
  - `night-drive` (Drum and bass): `visor`, the default helmet with a pale visor across the face, as a racer's.
- **A setting.** `helmet` in the settings, on by default, as a switch beside the rider's colours and board in Settings. Off, the rider's head is bare, as before. A ride opened by its address takes `?helmet=0` for a bare head.
- **The helmet is the theme's, not the song's.** `?theme=` changes it with the rest of the world.
- **In ink, with a stripe in the shirt.** Every helmet is the ink colour, the darkest the rider wears, so it reads against the pale head and the sky; a band or stripe takes the shirt's colour, so it follows a solid, the tie-dye and the psychedelic drift with the shirt. The cat ears' insides and the visor are paper.
- **No new draws.** The helmet is merged into the figure's geometry, so it squashes, flips, spins and is outlined with the figure, and appears in the after-images, in the same draw.

## Considered

- **A helmet the player picks**, as the board is. More to choose and nothing tying the rider to the world; the theme is the point of the request.
- **Helmets in the theme's own colours.** A theme's colours mean instruments (ADR 12); the rider's helmet stays out of them, as the rider's colours do.

## Consequences

- Most themes share the default helmet; a new theme can name its own by adding a line to the map.
- The figure's geometry grows by a few hundred triangles with a helmet on.
