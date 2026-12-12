# Surf a Song

A one-thumb music ride for phones. The song carries you forward; each instrument that is playing is a ribbon of surface shaped by its own sound, and you carve across them, pop, spin in the air and dive. There is no score and nothing to hit.

**Play it in a phone's browser: https://nwangemann.github.io/surf/** (portrait, sound on).

## Status

In development. The ride is playable on twelve synthetic songs, ten of them each in a world of colour of its own; rides from real songs are still to come. The design is recorded in [the architecture](docs/architecture.md) and the [decision records](docs/adr/).

## Songs

Every song here is synthetic: written as notes and patterns and played by the game's own small synthesizer, not recorded. No real band plays on them.

- **Sunset** (104 BPM): a calm, warm ride under a lowering sun.
- **Watercolor** (92 BPM): the slowest, drifting under morning mist with long held notes; brushes come in for its one peak.
- **Petal Parade** (118 BPM): a small parade through a spring meadow, kalimba, nylon guitar, marimba and a music box over an oom-pah tuba, all six instruments marching at once in its two parades.
- **Western Waltz** (108 BPM): a gallop across open plains from high noon to long shadows, twang guitar, upright bass and woodblock hooves under a whistled tune and brass stabs.
- **Blues** (96 BPM, swung): a rolling ride at blue hour, led by a harmonica.
- **Jacuzzi Slow Jam** (70 BPM, swung): a sultry 90s R&B groove late at night over a rooftop hot tub, a busy fingered bass line popping octaves and sliding into every chord, Rhodes and a silky pad under a smooth singing lead, with brushed hats, ghost snares and a shaker beneath.
- **Euphoric** (128 BPM): a festival night that ends in sunrise, four on the floor under a pumping supersaw, a piano alone in a long breakdown, the longest build and the biggest drop.
- **Hyperpop** (160 BPM): the busiest, five instruments at once, hard stops and half-time drops under a pink sky.
- **Liquid** (172 BPM, C minor): a rolling break with ghost snares over a slow, gliding sub bass, Rhodes-like keys, a warm pad and a breathing lead, under green light through the leaves.
- **Drum and bass** (174 BPM): the fastest, a night ride with one big drop.
- **Sunrise** (100 BPM) and **Rush** (140 BPM): the two plain test songs the game was first built on.

They are mono and sound like a small synthesizer.

### The ride

Every song is ridden downhill: the course runs downhill the whole way, steeper where the song is louder, swings in banked curves and throws a big launch every few bars, with kickers and jumps between. Pick a song and ride; there is nothing to set first. The jumps and launches are tall, the upper rails float at several heights, up to 10 m in the loudest parts, and a raised ledge stands under each upper rail, so you can jump onto the ledge and grind it as well as the rail above. For an easier ride, set Terrain to Calm in the settings: smaller air, every rail at one height and no ledges. Spin or flip and a counter in the top corner ticks up with each whole turn it makes, either way, then fades once you are still on the surface again. A grind does not end the count: spin into a rail, grind it and spin off it, and the turns keep adding up, with a small bonus for each link that grows the longer the chain, and the counter warms and celebrates louder with each one; it is the only number in the game, nothing is kept, and Rotation counter in the settings turns it off. The rider wears a helmet to match each world, a cowboy hat on Western Waltz's plains and cat ears in Hyperpop's candy world; Helmet to match the world in the settings leaves the head bare.

After most launches one instrument rises to a second level: a single rail floating above its ribbon. Do nothing in the air and you come down onto it and grind it, sparks flying and the rail ringing like metal; carve off either side to drop to the ribbon below, or pop off it.

Spinning in the air, put your thumb down and hold it still: the turn slows gently and the rider comes round to face forward, upright and ready to land. Lift or move the thumb and the turn runs on from there.

The downhill ride is new and has not been tuned on a phone yet.

## Controls

One thumb, anywhere on the screen:

- **Drag sideways** to carve across the ribbons. Lift the thumb and the rider glides on.
- **Tap** to pop. Hold the thumb still first and the pop goes higher the longer it was held; a bar at the top right fills as it charges.
- **Flick** and let go as it moves to pop the flick's way, with a trick its shape picks: straight up is a backflip.
- **In the air:** tap to pop again, drag sideways to spin and steer a little, drag up or down to flip, flick down to dive. Hold a second finger to float and grab the board; moving it picks the grab.

At a desk: the left and right arrows carve, Space pops (held on the surface, it charges), the up arrow pops, the down arrow dives, A and D spin, W and S flip, and the arrows pick the grab while Space is held in the air.

## Stack

Vite, React 19 and strict TypeScript for the shell; three.js on WebGL2 for the game; Web Audio for the music and its clock. No backend: nothing leaves the device.

## Run

```bash
npm install
npm run dev
```

Node 24 or later.

The iOS and Android apps wrap the same web app; Development, in the docs below, says how to build them.

## Docs

- [Architecture](docs/architecture.md)
- [Decision records](docs/adr/)
- [Standards](docs/standards.md)
- [Dependencies](docs/dependencies.md)
- [Data sources](docs/data-sources.md)
- [Development](docs/development.md)
- [How it is built with an AI agent](docs/ai-workflow.md)
- [Changelog](CHANGELOG.md)

## Licence

The code is MIT: see [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). The built-in songs, as audio and as rides, are [CC BY 4.0](LICENSE-SONGS.md): share and adapt them with credit to "surf contributors".
