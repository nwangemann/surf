# 15. Nothing steps: how the music shows

- Status: accepted
- Date: 2026-12-09
- Amends: [ADR 9](0009-look.md), [ADR 12](0012-instrument-layers.md)

## Context

ADR 9 gave the wave a pulse on each beat, and ADR 12 gave each layer a pop on each hit. Together with a camera kick, the whole picture jumped several times a second. On a phone this was jarring, and it was the first thing said about the game. The music should be in the environment: in colour, in light and in the shape of the path.

## Decision

**Nothing steps.** No value the music drives may change abruptly, and nothing changes size, position or field of view on a beat or a hit.

- **A limit on every music-driven value.** Whatever a shader or a transform reads from the music rises and falls over a quarter of a second or more. A unit test holds each signal's change per frame under that bound.
- **The music is in the surfaces.** Each playing instrument is a ribbon of surface whose shape is its own sound, laid along the path ([ADR 13](0013-free-ride.md), [ADR 14](0014-terrain-from-music.md)). Travelling over a crest as its note sounds is how rhythm is seen and felt.
- **Shaped ahead, and alive.** Near the rider a surface may also breathe with what is sounding now: by a small part of its height, and under the same limit as everything else.
- **A hit may start something that travels.** A hard drum hit can send a ripple spreading over the water or a glint running along a wall. It appears faintly, moves smoothly and fades. It never flashes, grows in place or moves the camera. The reduced-motion setting removes these.
- **Colour and light carry the form.** A section sets light and saturation, cross-faded over a bar (as built). A layer's part of the world blooms in and fades out over about a bar as the instrument enters and leaves (as built). Loudness moves colour and glow, smoothed.

| The music's         | Shows as                                                         |
| ------------------- | ---------------------------------------------------------------- |
| Instruments         | A ribbon each, present while it plays, in its colour             |
| Notes and hits      | Crests in that instrument's ribbon                               |
| Loudness            | The height and swell of the ribbon; its glow, smoothed           |
| Entrances and exits | Ribbons rising from the sea and tapering back; the layout shifts |
| Phrase              | The turn of the path and its bank                                |
| Section             | The climb and fall of the path; light and saturation             |
| Hard hits           | Travelling ripples and glints                                    |

**Removed:**

- the wave's lift and glow on each beat, and the lines between lanes;
- the pillars' jump and flash on each hit (they still rise and fall with the drums' presence and loudness);
- the bass swell's jump on a hit;
- the camera's field-of-view kick. ADR 4's "impact comes from camera kick and field-of-view punch" no longer holds; impact comes from the terrain, spray and sound.
- A layer's `pop` signal, replaced by the times of hard hits, which only start travellers.

## As built

- **The limit.** A value may change in one frame at 60 a second by no more than 1/15 of its range: a quarter of a second to cross it. `src/core/calm.test.ts` holds that on the fixture ride for every layer's presence and loudness, the loudness the surfaces and the sun read, the height of every ribbon at places the rider passes (the breathing), the section's light and saturation, and a ripple's strength.
- **Loudness** is a mean over 0.8 s wherever it is read (`src/core/layerSignal.ts`, and the surfaces' own copy for the breathing and the sun). A layer's `pop` is gone; its track keeps the times of its hard hits, which are the notes of strength 0.6 or more.
- **Ripples** (`src/core/ripple.ts`, `src/render/ripples.ts`). Each hard drum hit starts a ring on the sea round the drums' ribbon, 30 m ahead of where the rider is as the hit sounds. It starts at the ribbon's foot and spreads at 6 m/s, comes in over 0.45 s to at most half strength (by the hit's own strength) and is gone after 1.8 s, about when the rider reaches its middle. It is drawn in the drums' glow tint, added to the sea. With several ribbons side by side little sea shows, so where a ring crosses a ribbon that ribbon shows a soft band, 2.4 m to each side of the ring's line, of its own lighter tint. At most twelve are drawn at once, in one instanced draw. A song with no drums has none.
- **Reduced motion.** The ripples are left out, the watercolour pass keeps a quarter of its own slow movement, and the ride behind the song list is one still frame, when less motion is asked for: by the device's reduced-motion setting, or by the game's own setting (as the device says, less, full), which overrules it.
- The glint running along a wall is not built.

## Consequences

- The picture is calmer by rule, and the rule can be tested.
- With no pulse, a passage with no rhythm instruments shows no beat at all, only the long shapes of what is playing. That is accepted: quiet music gives a quiet surface.
- What answers the rider's own actions (spray, a ribbon's glow where it is touched, a tone on landing) is not music-driven and is not bound by this rule, but it must not flash the whole screen (ADR 9, safety).
