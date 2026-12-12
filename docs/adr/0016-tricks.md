# 16. Higher air, air pops and tricks

- Status: accepted. Amended by [ADR 17](0017-named-grabs-and-edge-slides.md): named grabs and edge slides; a flick on the surface starts a trick ([ADR 13](0013-free-ride.md), the flick); [ADR 20](0020-free-rotation.md): free rotation, a setting in which a flick sets a rate of turn, the rider is settled before landing and no landing costs speed; and by [ADR 30](0030-downhill-is-the-default.md): every song is ridden downhill, where a rotation counter shows whole turns in the air (the "no numbers" rule holds for the level rides). Its numbers raised after riding on a phone: see As built
- Date: 2026-12-10
- Amends: [ADR 13](0013-free-ride.md)

## Context

Riding the free ride, the maintainer asked for more of the air: higher jumps, double and triple jumps, and many more tricks. ADR 13 gave the air a pop of 0.8 m lasting a beat, a float, a dive and spins. That was too short an air for much to happen in, and a spin was the only thing to do there.

This stays a ride with no score ([ADR 13](0013-free-ride.md)): tricks are not counted, graded or shown as words or numbers. They are for the pleasure of moving, and the world answers them.

## Decision

- **Higher pops, the same gravity.** Gravity no longer comes from the pop's height. It is that of a hop `weight` (0.8 m) high lasting `jumpBeats` beats, as before, so a fall still keeps step with the song (since [ADR 24](0024-pop-length-follows-tempo.md) the pop's length follows the tempo smoothly, with no beat multiples). A pop on the flat now rises `popHeight`, 1.4 m, and hangs for about 1.3 beats.
- **Pops in the air.** A pop asked for in the air, clear of the surface, is a pop off nothing: a double, then a triple, and no more (`airPops` 2). Each rises `airPopHeight` (1 m) from where it is taken, keeps half of any rise it is taken in, and gives the float back. A pop asked for so close to landing that the surface will be met within `popBuffer` is kept for the surface, where a pop goes higher.
- **Flips.** A drag up or down in the air flips the rider head over heels about the line across the path: up is a backflip, down a front flip, a third of the screen's height a whole turn. Like the spin, the thumb's travel is sent all the time and the ride takes only its change while the rider is clear of the surface. A spin and a flip together make an off-axis rotation. A dive's flick is taken back out of the flip, so a dive is not a crooked flip.
- **Grabs.** Holding the pop in the air grabs the board: the figure crouches and the board is tweaked under it. A rotation still to be made tucks the figure. Both are drawing only (`riderPose.ts`).
- **Landing.** The rider comes upright from a flip as it straightens from a spin. A landing more than 0.07 of a turn off upright or straight is crooked and sheds sideways speed as before, up to the same limit.
- **The world answers a trick.** A clean landing tells the ride's happenings what the air held: a move for each half turn of spin, each whole flip and each pop in the air. The game answers with a short run up the song's pentatonic scale after the landing's own note, one note a move, in the ribbon's voice. Each pop in the air sounds one soft high note and taps the hand lightly. Nothing is shown.
- **Landings are softer.** With higher airs, a landing costs nothing under 4 m/s (was 3) and the most from 12 m/s (was 9), so tricks are not paid for in speed.
- **Keys at a desk.** A and D spin half a turn; W and S flip back and forwards.
- **The autopilot** flips about a third of the airs long enough for it, mostly backwards.

## As built

Riding on a phone, the maintainer found the jumps too low and too quick to fall, and the carve slow to answer the thumb. The numbers were raised, and the rule that a fall keeps step with the song was given up for the air:

- **Lighter air.** In the air after a pop, gravity is `airGravity` (0.6, from 0.65 for a floatier air) of the ride's. A pop on the flat rises `popHeight` 2.2 m (was 1.4) and is in the air about 1.2 s, two beats at 100 beats a minute (was about 1.3 beats). A pop in the air rises `airPopHeight` 1.5 m (was 1). Held, the fall is `floatGravity` 0.2 of that (was 0.3) for up to `floatBeats` 1.5 beats (was 0.75).
- **Only a pop's air is lighter.** A rider thrown by a crest or carried off a swell without popping falls under the ride's own gravity, as before. With the lighter gravity on every air, an idle rider was thrown clear off bass swells about one time in ten.
- **A quicker carve.** A full carve is a drag of `carveDrag` 0.14 of the screen's width (was 0.25), taken up at `grip` 14 a second (was 8), towards `carveSpeed` 11 m/s across (was 9).
- At full carve a pop now carries the rider about 13 m across, so it can overshoot a narrow ribbon. A shelf between ribbons (ADR 18) is 0.9 m under the lower edge, now 1.3 m inside one pop's reach. Coming onto the lowest ribbon from the sea, the thumb must be held until over the lip: let go on the side, the rider slides back down it.
- The autopilot judges how long an air will last with the lighter gravity. As a song ends and its ribbons sink, it does not climb onto ones about to go, so it can finish on the floor; its test counts time held on the floor only while a ribbon will still stand.

## Consequences

- With pops 1.4 m high a terrace 1.2 m up is now reached from the flat, without a crest. A triple reaches far higher than any terrace; the layout's terraces (ADR 13, ADR 14) are unchanged, so they are now easier to climb.
- Gravity is stronger than a 1.4 m pop lasting a beat would give, so falls are quicker and landings harder than before; the softer landing thresholds are there for that.
- One thumb can now do everything in the air: tap to pop again, drag across to spin, drag up or down to flip, hold a second finger to grab and float. A flip's vertical drag and the dive's flick are close gestures.
