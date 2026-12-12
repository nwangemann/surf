# 21. Ramps and big air from the music

- Status: accepted, 2026-12-10, with the recommended answers to its questions; built, 2026-12-10. Amended by [ADR 24](0024-pop-length-follows-tempo.md): a launch holds its shape past the lip, and gravity follows the tempo with no cliffs; and by [ADR 26](0026-baseline-terrain.md): jumps are laid where the song leaves a gap
- Date: 2026-12-10
- Amends: [ADR 14](0014-terrain-from-music.md) (sections and drops add shapes of their own), [ADR 13](0013-free-ride.md) and [ADR 16](0016-tricks.md) (the air after a ramp; how a long air is answered)

## Context

After riding on a phone, the maintainer asked for "more ramps and higher vertical terrain dynamics", and for "jumps that produce long air time moments where high complexity and long combinations of tricks can be invoked by the user".

Today nothing in the world throws a rider on purpose. ADR 14 lets a section or a drop act only through the path: a build climbs at a slope of at most 0.1, and after a drop the path falls at 0.14 for 2.5 s. It adds no shapes of its own. The ribbons' crests are tuned so that a rider who does nothing is never thrown, except a hop under 0.5 m off the drums and the guitar. The air comes from the rider's own pop:

- A pop on the flat rises `popHeight` (2.2 m when this was decided, 2.8 m since ADR 13's amendments) and lasts about 1.2 s (now about 1.4 s) at 100 beats a minute, under `airGravity` (0.65 of the ride's gravity). The ride's gravity is set from the beat: 17.8 m/s² at 100 beats a minute and 34.8 at 140, so an air is shorter in a quicker song.
- Two pops in the air (`airPops`) each add 1.5 m (1.4 m since ADR 13's amendments), and a held pop floats at `floatGravity` (0.2) for up to 1.5 beats.
- A whole combination therefore lasts about two seconds: room for a spin and a flip, or a grab and a change of grab (ADR 17), and little more.

Every move a combination needs exists already: spins, flips, named grabs switched by moving the holding finger, pops in the air, free rotation and its heightened look past the speed limit (ADR 20). What is missing is the time and the height to string them together, and a world that offers that time where the music asks for it.

The music gives the places. The compiler already finds sections and their tiers (0 to 3), and drops: a peak section whose loudness, averaged over 3 s, leaps by at least 0.1 over the 3 s before it (`dropsOf` in `compile/shape.ts`). Both synthetic songs have two drops. Sunrise, at 100 beats a minute, has its choruses at 29.3 s and 67.7 s. Rush, at 140, has drops at 27.9 s and 48.5 s, the first after a four-bar build. At the middle intensity the ride runs at 20 to 21 m/s there.

## Decision

Three kinds of ramp, all fixed to the path, all seen coming, all from the music. None jumps to the beat (ADR 15): each is a shape, laid along the path so that its lip reaches the rider as the moment it answers is heard.

### The launch: one or two a song, at its biggest drops

- **Where.** At most two launches a song: its drops, ranked by how far the loudness leaps, the second at least 30 s from the first and neither in the song's first 10 s. A song with no drop has no launch.
- **The rider leaves as the drop hits.** The launch's lip is where the rider is at the drop's downbeat. The build is the run-in: over the build's last bar the whole world rises into a ramp `launchHeight` (3 m) high, gently at first, then curving up to a lip at the slope limit, `slopeMax` (0.45). So the ramp is inside the limits every surface keeps, and needs no exception.
- **The whole world lifts.** A launch is one height added to every surface across the path: every ribbon, the shelves, the floor and the bowl's walls and deck. Wherever the rider is across, they meet it. It is the same height everywhere, so the gaps, terraces and walls keep their shapes on top of it. Behind the lip the lift falls back to nothing over the first half of the air, and the path's own plunge after the drop carries on below. The landing is on a falling face.
- **A long air, set by the song's speed.** An air off a launch falls under its own gravity, worked out by the compiler from the speed at the lip. It is chosen so that a rider who does nothing is in the air for `launchAir`: 3 s, 3.5 s and 4 s at the three intensities. On the synthetic songs at the middle intensity this gives about 5.7 m/s², a third of the ride's gravity at 100 beats a minute and a sixth at 140. The rider rises about 7.5 m over the lip and comes down about 70 m further on. The launch's gravity is stored with the launch, so the simulation and the autopilot read the same number.
- **Popping the lip goes higher.** A pop taken on the launch's ramp raises the top of the arc by the pop's own height, about 0.4 s more air. Pops in the air rise their usual 1.5 m under the launch's gravity, about a second more each. With both, an air lasts about 6 s.
- **The landing costs nothing.** A landing from a launch keeps all speed, whichever rotation mode the player chose (in tricks mode a crooked landing still sheds sideways speed as today). The sound, light, spray and tap still grow with how hard it was: a launch lands at about 11 m/s, the heaviest tap.

| Intensity | Speed at the lip | Air, untouched | Top over the lip | Ahead at landing | Popped at the lip |
| --------- | ---------------- | -------------- | ---------------- | ---------------- | ----------------- |
| 0         | 17 m/s           | 3 s            | 5 m              | 50 m             | 3.5 s             |
| 1         | 20 to 21 m/s     | 3.5 s          | 7.5 m            | 70 m             | 3.9 s             |
| 2         | 24 to 25 m/s     | 4 s            | 10 m             | 95 m             | 4.4 s             |

(Worked from the synthetic songs' drops, landing 3 m below the lip; the plunge lowers it further and lengthens the air a little.)

### Kickers where a section lifts

- **Where.** At the start of every section whose tier is higher than the one before, unless a launch is there or within two bars.
- **What.** The same world-wide lift as a launch, smaller: `kickerHeight` (1 m) over the half bar before the section starts, curving up to a 0.45 lip, falling back over the half bar after.
- **The air is a pop's.** Off a kicker the rider falls under `airGravity`, as after a pop, not under the ride's full gravity as when thrown by a crest. At 20 m/s that is about 1.7 s of air and 3.5 m up at 100 beats a minute, and 0.9 s and 1.8 m at 140. A pop on the kicker adds to it.
- On the synthetic songs: sunrise's first verse; rush's first verse and its build.

### Kickers on the drums

- **Where.** On the drums' ribbon only: in each four-bar phrase, its strongest hit, if that is at least 0.85 of the song's strongest. Not within two bars of a launch or a section's kicker.
- **What.** The hit's crest is replaced by a kicker, `drumKicker` (0.5 m) over the few metres before the hit, its lip at 0.3, where the rider is as the hit sounds. That is a small throw of 1.1 s at 100 beats a minute and 0.6 s at 140, under `airGravity`.
- The ribbon's own shape and limits still apply, so a kicker can be ridden round.

### Taller shapes in the peaks

- In a tier-3 section every ribbon's swell is `peakSwell` (1.3) times as deep, eased in and out over two bars. Crests are unchanged.
- The characters' rule still holds: a rider who does nothing is not thrown off the four smooth ribbons. If a song's peak breaks that rule, its swell is lowered until the rule holds.

### A long air, answered as it goes

ADR 16 answers a clean landing with a run of notes, one for each move of the air. After a launch that run would be long, and late.

- **In a launch's air each move sounds as it is made**, climbing the song's pentatonic scale from the launch's first note: a half turn of spin, a whole flip, a grab once it counts (ADR 17), a pop in the air. The voice is the instrument loudest at the drop.
- **The landing resolves it** with the scale's root, in the ribbon's own voice, louder the more moves the air held.
- **Light.** Each move brightens the rider's streamer a step, and the landing's ring of light is wider by the same count. Nothing is written, counted or shown as numbers.
- Short airs, off kickers or pops, are answered after landing as today.

### The camera in a launch

- In a launch's air the camera follows more of the rider's height (from 0.3 rising to 0.8 of it). It draws back a few metres and widens a little, so that the rider and the ground ahead are both in view. It eases back over a second after landing and never kicks (ADR 15).
- The landing is about 70 m ahead, where the world's bend begins to hide the ground. The camera's rise is meant to bring it back into view. Frames will show whether it does.

### The course, the checks and the autopilot

- **A course carries its lifts**: for each launch or kicker, its kind, where its rise starts and where its lip is, its height, the ribbon it stands on (drums' kickers only), and for a launch its gravity. A ride without them has none, so the version stays 2. The heights are still computed by the one surface function in `src/core`, from the course.
- **`checkRide`** adds: every lip is in view for the sight time; every lift keeps the slope and bend limits; a rider who does nothing off a launch lands on a surface within reach; a launch's gravity is between a tenth and 0.65 of the ride's.
- **The autopilot** rides launches and kickers as any rider would, since it cannot miss a lift the width of the world. In a launch's air it plans its spins and flips by the longer air, as it plans any air.

## Considered

- **Landing as the drop hits**, with the rider leaving about 3.5 s before. Then the drop is the landing, not the release. Leaving as the drop hits makes the build the run-in and the drop the moment of flight. It also lands on the plunge the path already makes, without a new landing face.
- **The launch's air under `airGravity`**, as after a pop. A 3.5 s air would then need a lip at a slope over 1 and a top 15 m up at 100 beats a minute: far beyond the limits, and out of the camera's reach. At 140 it would be steeper still.
- **Launches on one ribbon** (the loudest at the drop), like the drums' kickers. A rider on another ribbon would miss the song's biggest moment. Lifting the whole world, the walls included, means everyone flies.
- **Steeper lips than `slopeMax`** for every ramp. Not needed: the length and height of the ramp give the speed, and the solved gravity gives the time.
- **Answering every air as it goes**, not only a launch's. Short airs are over before more than a note or two could sound. A run after landing is the answer the maintainer already rode.

## Consequences

- The world now throws the rider on purpose, a few times a song. A player who does nothing still rides the whole song; at the drops they fly.
- A launch's air falls at a different gravity from every other air: slower and lighter, a held moment. It is meant to read as the music lifting the rider rather than as the physics changing.
- The drums' ribbon can now throw a rider who does nothing, a few times a song. `characters.test.ts` excludes the kickers from the drums' hop count and tests them on their own.
- The landing is near the edge of the world's bend. If the camera cannot show it, the bend lessens in a launch's air (a change to ADR 9's look), decided from frames.
- Golden rides, the fixture and every built ride are remade; built rides from before have no lifts until they are rebuilt.

## Answered

The maintainer accepted the recommended answer to each question, 2026-12-10:

1. The rider leaves the lip as the drop hits.
2. A launch's air is the lighter, held moment of about 3.5 s.
3. A song with no drop has no launch.
4. Moves sound as they are made in a launch's air only.

## As built

- (a) Where the lifts go: `liftsOf` in `src/core/compile/lifts.ts`, called by `compile`, which puts them in the course's `lifts` (the `Lift` type in `types.ts`: kind, the song time of the lip, where the rise starts, the lip and where it has fallen back, its height, and a launch's gravity). The numbers are in `RIDE` (`rideTuning.ts`). Drops are ranked by `dropLeapsOf` (`compile/shape.ts`). No lift stands in the song's first two bars, where it could not be seen coming. Rush's two drops are 20.6 s apart, so it has one launch, at the bigger (48.5 s), and its first drop has a section kicker. On sunrise, at 100 beats a minute: a kicker at the first verse, launches at both choruses (gravity 5.6 to 5.9 m/s²) and five drum kickers. On rush, at 140: kickers at the first verse, the build and the first drop, one launch (gravity about 5.5 m/s²) and three drum kickers. Nothing reads the lifts yet: the surfaces, the ride and the picture are unchanged until (b).
- (b) The lifts in the surface (`surface.ts`): launches and section kickers are one `lift` profile along the path, added to every height (ribbons, shelves, the bowl, and the sea, which the renderer now draws on it, in rows a metre apart so it follows the curve). `addRamp` shapes each: a power of the way along from the rise's start, so it starts flat and reaches the lip's slope at the lip (0.45 for the world's ramps, `drumLip` for a drum kicker); over the lip the slope turns down at half the bend limit until level, then the ramp eases back to nothing by `s1`. A drum kicker is added in the drums' shape in place of its hit's crest, so the ribbon's limits still apply to it. `drumFall` became 5 m (from 3): a shorter fall could not keep the limits. Peak sections deepen every swell by `peakSwell` (1.3), eased over two bars centred on their edges; the characters' rule held on both synthetic songs without lowering it. `checkRide` adds the four checks of "The course, the checks and the autopilot". "In view" is read as the lip coming at least the sight time into the song, the path's own sight check covering the rest. The landing check throws a rider from the middle line at the surface's slope at the lip, under the launch's gravity: on the synthetic songs they land after 2.8 s, 3.2 to 3.3 s and 3.8 s at the three intensities on sunrise, and 3.0, 3.7 and 4.3 s on rush, 50 to 108 m ahead. The check allows 0.75 to 1.5 of the planned air. Until (c) the ride still throws a rider off a lip under the ride's own gravity. The autopilot stops weaving a second before a launch's lip, so the long air does not carry it to the bowl's wall. The characters' test leaves the ramps out of its count, and holds that an idle rider is thrown off every drum kicker. The fixture and the golden rides are rebuilt.
- (c) The ride (`ride.ts`): `leave` records the lift that throws an air (`airFrom`, by `liftLeft`): a launch or a section's kicker from where its run-in stands at least half its height to 4 m past its lip, a drum kicker only from the drums' ribbon. `airPullAt` gives the air's gravity: a launch's own, `airGravity`'s share off a kicker or after a pop, else the ride's. From 2 m before a launch's lip the surface lets go of the rider under the launch's gravity, so the throw comes at the lip. A pop on the ramp leaves at `√(rise² + 2gh)`, raising the top by the pop's height; a dive is no weaker than after a pop. The landing from a launch keeps all speed. Two things the ride had to learn: time in a launch's air does not count towards the return (a 4 s air over the floor had the swell take the rider up the moment they landed), and no swell starts a return that would carry the rider over a launch's lip. Ridden idle on the synthetic songs every launch throws: 2.9 to 3.0 s, 3.1 to 3.4 s and 3.9 to 4.3 s at the three intensities on sunrise, 3.0, 3.1 and 4.3 s on rush. A pop just before the lip adds about a pop's height and 0.2 s or more; a pop in the air about a second. The autopilot spins as many whole turns as the air holds, up to two (`BOT.maxTurns`), and still needs `lipSec` (without it, it pops into the run-in and misses the throw). `launch.test.ts` holds all of this.
- (d) The answer and the camera. In a launch's air the ride tells each move as it is made, as `RIDE_FX.move` with the count so far, in the voice of the ribbon loudest at the drop (`loudnessAt` at the lift's time, kept as `airVoice`): each half turn of spin and whole flip once completed from the pose the air began in, a grab once it counts, and a pop in the air (told straight after its own `grab` or `airPop`, whose note the game then leaves out). The landing tells `RIDE_FX.resolve` straight after its `land`, with the moves held (any the landing's pose completes included), in place of a `trick`, and the game sounds the root of the scale in the ribbon's voice, louder for more moves (`resolveNote`, `resolveLevel`), in place of the landing's walking note. The streamer brightens and widens a step a move (`streamerGlowAt`, up to six steps), fading over the ring's life after the landing, and the landing's ring spreads a quarter faster for each move, so it is that much wider. The camera's share of the launch view (`launchViewAt`) rises smoothly over 0.8 s from the lip and eases back over 1 s from the landing; at its full the camera follows 0.8 of the rider's height, sits 4 m further back and 1 m higher, and sees 10 % wider (`launchCamera*` in `RIDE`). In frames of sunrise's first launch (`?course=synth-01-sunrise&bot=1&freeze=1`, t 29.2 to 34) the rider and the ground ahead stay in view through the air, the far ground and the landing area at the top of the air included, so the world's bend is left as it is. The rider is small near the top of the air. On the autopilot's ride of sunrise the first launch tells five moves.
- (e) Measured with `npm run measure` against ADR 9, on the development machine (Apple M1 Pro) while other work ran on it, over 10 s of the built sunrise ride from 26 s, ridden by the autopilot through its first launch (`?course=synth-01-sunrise&bot=1&t=26`). The ramps cost no draw call: 19, as on the fixture ride before them. The sea drawn in rows a metre apart to follow the lift adds a few hundred triangles at most (55,000 on sunrise, 54,800 on the fixture ride, against 54,700 at ADR 19). Every frame was on time at a phone's 780 × 1688 pixels and at nine times those pixels with the scale held at 1, where drawing took 11.9 ms median, as before. Script time read 3.3 ms median at phone size on sunrise and 3.5 ms on the fixture ride, as ADR 19 read on the busy machine, and 2.0 ms at nine times the pixels. Allocation sampled at 193 bytes a frame across the whole app, as before, no function of the game above 9. The browser tests pass, except that the flick tests sometimes fail when the machine is loaded, as they did before the ramps. A launch's air cannot have a browser test of its own yet: the fixture ride has no lifts, and the built rides are not kept in the repository.

- (f) With the taller, livelier ribbons of ADR 14 (2026-12-10) a ribbon's own crest or dip on top of a launch's ramp could cut its throw short, and breathing could move the lip. So up each launch's ramp every ribbon's shape runs straight from the foot of the ramp to its lip, and the breathing is stilled through a lift and a launch's air (ADR 14). A pop taken within 2 m short of a launch's lip (`LIP_BEFORE`) leaves at the lip's own rise speed, so a pop a moment early keeps the whole ramp. `launch.test.ts` measures a pop in the air at the top of the idle air, not at a fixed time after the lip: the rider now leaves at the lip and is still rising a second later, and a pop in the air keeps only half a rise (ADR 16).

## Built in five parts

- (a) Where the lifts go: the launch, section and drum kickers chosen from the analysis in `compile`, carried in the course; unit tests that each sits where its music is.
- (b) The lifts in the surface function and its limits; `checkRide`'s new checks; the fixture and golden rides rebuilt; the peaks' taller swell with the characters' tests.
- (c) The ride: a launch's air and its gravity, pops on the ramp and in the air, the free landing; kickers' airs under `airGravity`; ride tests on both synthetic songs that an untouched air lasts `launchAir`. The autopilot through every launch.
- (d) The answer and the camera: moves sounding as made, the landing's resolve, the streamer and ring; the camera in a launch's air; frames from the lip, the top and the landing.
- (e) `npm run measure` against ADR 9, and the docs.
