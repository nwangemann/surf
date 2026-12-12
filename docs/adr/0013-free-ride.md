# 13. A free ride on the song's surfaces

- Status: accepted; built. Amended by [ADR 16](0016-tricks.md): higher pops, pops in the air, flips and grabs; by [ADR 17](0017-named-grabs-and-edge-slides.md): named grabs and edge slides; by [ADR 18](0018-shelves-between-ribbons.md): a shelf one pop below in every gap; by [ADR 19](0019-the-bowl.md): the bowl replaces the sea outside the outermost ribbons and the hard stop at `acrossLimit`; by [ADR 20](0020-free-rotation.md): free rotation, a flick setting a rate of turn; and by [ADR 22](0022-steering-in-the-air.md): steering in the air, and a carve that follows the thumb; and by [ADR 30](0030-downhill-is-the-default.md): every song is ridden downhill, where a rotation counter shows whole turns in the air (the "no numbers" rule holds for the level rides)
- Date: 2026-12-09
- Supersedes: [ADR 8](0008-controls-and-feel.md). Amends: [ADR 2](0002-game-design.md), [ADR 4](0004-song-clock.md)

## Context

The first playable build put the surfer on a flat strip 5 m wide with three lanes, things to collect and things to avoid on an eighth-note grid, a score with a multiplier, and a pulse through the picture on every beat. Played on a phone, it was not fun. It read as a score-chasing lane runner with a song behind it, and the beat pulse was jarring.

What is wanted is not a game of that kind at all. It is a ride taken for its own sake: a free, smooth, physical surfing or snowboarding simulation, in a landscape the song itself generates. The pleasure is in moving well, and in seeing a clear and original link between the structure of the music and the structure of what is ridden. Several instruments playing means several physical surfaces to ride; one instrument left means one surface; every change in the music is a change in the surface.

## Decision

**A pure ride. No score.** There is no score, multiplier, flow meter, par, stars, pickups, hazards or fail state. Nothing is collected and nothing is avoided. The song plays from start to finish and the player rides it.

### The world: one ribbon for each instrument

- **Each instrument that is playing is a ribbon of surface**: its own strip of rideable water running along the song's path, in its own colour ([ADR 12](0012-instrument-layers.md)), with open gaps between it and its neighbours.
- **A ribbon exists while its instrument plays.** It rises out of the sea ahead when the instrument enters and tapers back down into it when the instrument stops, so a rider on it is let down, not dropped.
- **A ribbon's shape is its instrument's sound** ([ADR 14](0014-terrain-from-music.md)): loudness, notes and silences, laid along the path so that each rise reaches the rider as it is heard.
- **The ribbons share the space by who is playing.** Low instruments sit low and in the middle, high ones higher and further out, like terraces of a valley. When instruments enter or leave, the others spread or close up over a couple of bars. One instrument alone has the whole middle to itself.
- **The sea** lies under everything: flat, calm, in no instrument's colour. It is what is ridden in a silence and where a rider lands after missing a ribbon. A ribbon's start always rises from it, so there is always a way back up.
- **Shaped ahead, and alive.** The shape is fixed to the path and seen coming. Near the rider it also breathes gently with what is sounding now, smoothly and never by a step ([ADR 15](0015-nothing-steps.md)). The breathing is a function of song time, so the simulation and the picture agree on it.
- Every surface's height is one pure function in `src/core`, read by the simulation and the renderer alike.

### The ride

- **Forward motion stays the song's** (ADR 4, unchanged). Position along the path is looked up from song time, which is what makes each note's rise arrive as it sounds. Speed is felt through the shapes and through the rider's own sideways momentum.
- **Across, with momentum.** The simulation carries sideways position and speed. A drag of the thumb sets a **carve**: a sideways speed to reach, not a position, so the rider draws arcs. The slope under the rider pushes on them: a bank holds a turn, a rise slows and returns them. With the thumb lifted the rider glides on, losing sideways speed slowly.
- **Real but forgiving.** On open surface the thumb always wins: the carve's pull is stronger than any ordinary slope. Only steep sides win, which is what makes them sides.
- **Air comes from the shapes.** When the surface falls away faster than gravity (over a crest, off a ribbon's edge), the rider leaves it. A tap is a **pop**, which adds upward speed: a hop on the flat, a launch when taken on a rising slope. Gravity is set from the beat, as before, so a pop from a crest lasts about a beat.
- **Between ribbons.** Carve off an edge to drop to a lower ribbon or the sea; take air off a crest or an edge to reach a higher one. Any surface can be landed on.
- **In the air:** hold to float, swipe down to dive, drag sideways to **spin**; steering waits for the surface.
- **Landings are physics, not judgement.** Meeting a downward slope keeps the rider's speed and feels smooth; a flat or crooked landing splashes and sheds sideways speed. Nothing is graded.
- **Kept:** the fixed 120 Hz step, intents with song-time stamps, the intent log as the replay, the same run at any frame rate, time never slowing.

### What answers the rider

The world, and no numbers.

- Spray and wake from carving and landing.
- A ribbon glows where it is touched.
- A soft tone in the song's key on landing on or brushing a ribbon.
- On screen: a pause button and a thin line showing how far through the song the ride is. Nothing else.

### Controls

One thumb, through the same intent layer. Intents: `carve c` (−1 to 1), `release`, `popDown`, `popUp`, `dive`, `spin r`.

- Drag sideways: carve on a surface, spin in the air. Relative to where the thumb came down.
- Tap (a quick touch, or any second finger): pop. Held: float.
- Swipe down: dive.
- One scheme. A second, where the drag names a position, was kept open at first; in December 2026 the maintainer dropped it, and with it the control-scheme setting.

### Starting values

All in `src/core/tuning.ts`, changed from the tuning panel. They are first guesses.

| Constant      | Start                                                                                       |
| ------------- | ------------------------------------------------------------------------------------------- |
| Ribbon width  | 5 to 14 m, by the instrument's share of the sound; one alone, 16 m                          |
| Gaps          | 1 to 3 m across; each terrace about 1.2 m above the one inside it (a crest pop reaches it)  |
| Entering      | a ribbon rises from the sea, and tapers back, over one bar of distance                      |
| Breathing     | at most 15% of a shape's height, changing over a quarter of a second or more                |
| Carve         | full carve 9 m/s sideways, at a thumb offset of 25% of screen width; grip 8 a second        |
| Glide         | sideways speed halves in 1.5 s with the thumb lifted                                        |
| Slope pull    | gravity across × slope, capped so open surface never out-pulls the thumb                    |
| Pop           | 0.8 m on the flat; adds to the surface's own rise under the rider                           |
| Spin          | one full turn for a drag of 50% of screen width                                             |
| Camera        | follows half the rider's sideways travel and their height; rolls with the bank; never kicks |
| Forward speed | as ADR 8: 14 to 20 m/s, up to +45% at peak intensity                                        |

## As built

The ride is `src/core/ride.ts`, beside the lane simulation until it replaces it. Its numbers are in `RIDE` (`src/core/rideTuning.ts`), not in `tuning.ts`.

- **Across.** With the thumb down, sideways speed closes on `carve × 9 m/s` at 8 a second, solved exactly for a step. With it lifted, sideways speed halves every 1.5 s.
- **Slope pull** is 12 m/s² for a slope of 1 across the rider, and never more than 20 m/s². A full carve can give 72, so on open surface the thumb wins: straight up the flank of a dome it still makes more than half its speed.
- **Sides.** Steeper than 0.9 is a side. A rider moving up one loses sideways speed at 150 m/s² for each 1 of slope beyond that; the loss stops at standstill and never throws back, and the ordinary pull then slides them down. A rider on the sea who carves at a ribbon runs a little way up its foot and no further. Going down a side nothing is added.
- The rider cannot go more than 26 m from the middle line.
- **Leaving the surface.** Each step the rider keeps the upward speed the surface gave them at the last one and falls under gravity; if that leaves them above the surface, they are in the air. So a crest throws them and an edge drops them, with no rule for either. The surface's upward speed is its real rise over the step along the path, plus its slope across at the rider's sideways speed: in full going down, but going up only a slope of 0.3 counts and a side's counts for nothing, so a bank ends in a small hop and a side is not a ramp.
- **Gravity** is `8 × pop height ÷ (pop beats × beat)²`: a pop on the flat rises 0.8 m and lands `jumpBeats` beats later (17.8 m/s² at 100 beats a minute). Amended by [ADR 24](0024-pop-length-follows-tempo.md): the pop's length follows the tempo smoothly, 22.5 m/s² at 100.
- **A pop** adds `4 × pop height ÷ pop time` to the surface's upward speed, so it launches from a rising slope. It takes on the surface and within 0.15 m above it; asked for higher up, it is taken on landing if that comes within 0.12 s.
- **Within 0.15 m of the surface** the rider still has their edge and the carve grips, so small hops off ripples do not interrupt a turn, and nothing is told of a hop that never rose above that. Higher, sideways speed is kept as it is: steering waits for the surface.
- **Float** is 30% of gravity while the pop is held and the rider is falling, for up to three quarters of a beat each air. A tap is therefore exact. **A dive** is three times gravity until landing.
- **Landing** is meeting the surface, whichever it is. The state records it with the ribbon (or the sea) and the speed of meeting.
- **Between ribbons.** Carving off an edge drops the rider onto the ribbon below or the sea with their sideways speed kept. A pop from the flat reaches a terrace 0.9 m up; one 1.2 m up needs a pop from a crest. The drums' crests as first built (0.7 m) threw such a pop about 3 m; as tuned since (0.24 m, ADR 14) one just reaches the terrace. A rider in the air who meets a side is set down on it where they meet it, which near the top means they ride onto the ribbon, and lower down means the side takes their speed and slides them back. Only a face that would lift them more than 0.3 m in a step turns them back in the air.
- **The lowest ribbon can be carved onto from the sea.** At 0.6 m its side is barely a side, and gives a small hop at the lip. A terrace's side cannot.
- **A ribbon's rise and taper** need no rule: a rider in its line is lifted with it and let down with it, never more than a few centimetres off the surface.
- **Spins.** The `spin` intent carries the thumb's sideways travel since it came down, in turns. A rider clear of the surface turns by each change in it, following at 14 a second so that it never snaps; on the surface the travel is noted and nothing turns. Landing sets the heading to the nearer of forwards and backwards, and the rider comes round to it at 8 a second.
- **Landings are physics.** What counts is the speed at which rider and surface meet: the rider's fall less the surface's own. Under 3 m/s costs nothing; from there to 9 m/s it costs up to half the sideways speed. A pop on the flat meets at 5.3 m/s and costs a fifth. A rider thrown by a crest who comes down on the back of the next meets it at about 2 m/s and keeps everything; the same throw onto the level meets at 6. A landing more than 0.07 of a turn off straight costs up to 60% more, the most when sideways on. A held carve makes the speed up again within a quarter of a second, so none of this is a penalty that lasts.
- **The same ride at any frame rate.** On the fixture ride a seeded script of several hundred carves, pops, floats, dives and spins reaches the same state, bit for bit, stepped at 30, 60, 120 and 144 frames a second, at an uneven pace, and with each intent arriving a frame late as in play; and the log a live ride leaves replays to the same state.
- **Controls.** `src/input/rideTouch.ts`. A drag of a quarter of the screen's width is a full carve, measured from where the thumb came down. The same drag is sent as spin all the time (half the width is a full turn), and the ride takes only its change while the rider is clear of the surface; the travel a thumb makes in the air is taken out of the carve, so the rider lands carving as they left. A touch under 220 ms that moved less than 10 px pops when it lifts; a second finger pops when it comes down and floats while it stays. So one thumb alone cannot float: how a float is reached with one thumb has not been tuned on a phone. A flick of 56 px downward within 160 ms dives. Keys at a desk: a held arrow is a full carve, space pops and floats, the down arrow dives; the keys do not spin.
- **Camera.** 11 m behind the rider and 6 m above the surface under them, looking 18 m ahead, 72° top to bottom. It follows nine tenths of the rider's travel across, not half as first set down: held upright a phone sees about 36° across, and at half the rider left the picture 3 m off the middle line. With that the rider stays in view out to the limit across, and three or four ribbons are in view ahead.
- **What answers the rider** (`src/core/touch.ts`), all from the ride's state, so a replay answers the same way. The ribbon under the rider is lit in its own lighter tint for about 3 m round them, at a little over half strength, fading as they rise and gone 1.2 m up; a carve presses more light out of it, up to a quarter more and 1.2 m further at a full carve's speed, swelling as smoothly as the carve itself; the sea does not glow. A landing on a ribbon after a real air sends a ring of the same light out from under the rider at 9 m/s for 0.9 s, stronger the harder the landing. The same landing sounds one soft note (`src/audio/tone.ts`): a note of the major pentatonic scale of the song's key, which a minor key shares with its relative major, from middle C's octave for the two lowest instruments and an octave higher for each two above; each landing takes the note three steps on, so a run of landings is a small tune. It lasts 0.7 s at a gain of 0.07 to 0.16 by how hard the landing was, and a landing softer than 1.5 m/s or on the sea sounds nothing. The note is in the voice of the ribbon's instrument (`TONE_VOICES`): the bass round and long, the drums a short knock, the keys a bell, the voice slow to come in and singing on, the guitar plucked, the synth with a little buzz, quieter the brighter. A landing also splashes (`src/audio/tone.ts`): a short band of noise falling in pitch, on the sea from 1.5 m/s and on a ribbon from 3 m/s, at a gain of at most 0.1 (0.13 on the sea). A carve hisses: the top of the same noise, from 2 m/s across to a gain of 0.04 at a full carve, following the rider's sideways speed while they are on a surface and silent in the air and in a pause. None of these has been judged by ear yet. A brush without a landing sounds nothing. The same happenings are offered to the hand (`src/core/haptics.ts`): a light tap for a pop, and a light, medium or heavy one for a landing on a ribbon or the sea by how hard it was (medium from 4 m/s, heavy from 7.5; under 1.5 nothing). On the web nothing makes the tap: the game takes a `Haptics` from whoever starts it, and the native shell is to give it the phone's. The autopilot's ride taps nothing. Nothing answers by moving the camera, flashing the screen or showing words or numbers.
- **The rider's body** (`src/core/riderPose.ts`, `src/render/rider.ts`) is drawing only and reads the state: it leans into the carve, the board turns and pitches with its travel, the figure stretches in the air and is squashed for a moment by a landing, by the speed the state recorded for it. The board's pale nose and the figure's leading arm show which way it faces. The simulation knows nothing of the pose. Behind the rider a streamer of light and a wake on the water show the line just ridden (`src/core/trail.ts`, `src/render/wake.ts`), from a record of the ride taken at fixed steps. Spray flies where they come down onto the water, by how hard, and a little where they leave it; a hard carve (from 4 m/s across) throws a low fan of smaller drops off the outside of the turn (`src/render/spray.ts`), all read from the same record.
- **On screen** there is a pause button and a thin line for how far through the song it is, and nothing else. The line has a small gap where each section of the song begins, so the song's form can be read from it. A pause offers to resume or to start over; the song's end shows its title and offers only to ride again, which starts it from the top without leaving the page. Picking another song waits for the song list. One exception, for the first ride only: a pale thumb mark near the bottom of the screen shows the carve, the pop and the spin, each until the player has done it, with no words and on its own slow time. It is gone for good once they have.

## Consequences

- Everything about scoring goes: the flow meter and multiplier, timing windows, combo, the muffled-music state, par and stars (ADR 2, ADR 7), and the numbers on the heads-up display. So do ADR 8's lanes, rails, ramps, rocks, walls and droplets. The simulation is rewritten round surfaces; its frame (steps, intents, replay, hashing) is kept.
- With no goal, score or danger, the whole experience rests on two things: how the motion feels, and how clearly the surfaces read as the music. The ride is built first on one hand-made stretch so that its feel can be judged on a phone as early as possible.
- Separate ribbons with gaps mean more leaving and landing than one continuous surface would, and smooth carving was asked for as strongly as separate surfaces. Wide ribbons, small gaps, the sea underneath and landings that never punish are there to keep it smooth. If play shows it is choppy, the gaps and terraces are the first values to change.
- A song with six instruments gives six ribbons in a portrait view. The share-by-loudness layout keeps quiet instruments narrow.

## Amendment: the charged pop

Added 2026-12-10, after the maintainer rode on a phone and asked for a long press to jump higher than a tap. Their answer to how: charge, then cap.

- **On the surface, a thumb held still charges the pop.** A tap (under 0.22 s) pops as before, `popHeight` (2.2 m). A thumb held still longer pops when it lifts, higher the longer it was held: from `popHeight` at the end of a tap to `chargedPopHeight` (3.4 m) at 0.6 s, in proportion. Past 1.2 s the thumb is resting, and lifting it pops nothing.
- **A bar shows the charge.** Once a touch has outlasted a tap, a pale vertical bar at the top right, just under the pause button (under the left one when left-handed), fills from the bottom by a full charge and fades at the cap. It sits where the thumb never hides it, and replaced a ring drawn under the thumb. Its timing is in the style sheet, started when the thumb comes down, so the frame loop does nothing for it. Moving the thumb (a carve) takes it away.
- **Only from the surface.** A thumb that comes down in the air is not charged: a tap there is an air pop as before, and every air pop is the same. A charged pop asked for just before landing keeps its charge.
- **The ride sees one number.** The `popDown` intent's value is the charge, 0 to 1, and a pop's happening carries it. The autopilot and the second finger pop with 0, as before.
- **Keys:** Space pressed on the surface charges and pops when let go; in the air it pops and floats as before.

The tap's height is unchanged, so the shelves (ADR 18) and the autopilot are unchanged. A charged pop glides while it charges (the thumb is not carving), so it goes less far across than a full-speed tap. The tap is not lowered to set the two further apart as a short and a high jump.

## Amendment: the flick

Added 2026-12-10, from the maintainer's answer to how a flick should pop: the flick's shape picks the trick.

- **A quick flick on the surface pops the rider its way.** A thumb that came down on the surface (since the next amendment, anywhere), travelled at least 48 px at an average of at least 0.4 px a millisecond, and lifted within 0.3 s of coming down is a flick. A carve is slower or held longer, so a drag that carves and then lifts pops nothing, as before. A flick pointing more than 18° below across is not one (a flick down is the dive's, and does nothing on the surface).
- **It pops a tap's height** (`popHeight`), never charged.
- **Its sideways part throws and spins.** The rider leaves at `flickSpeed` (8 m/s) times the flick's sideways share, whatever the carve was. The spin is that share in halves of a turn, rounded: within about 15° of straight up none, then a half turn, and from about 50° off upright a whole turn, the flick's way.
- **Its upward part adds a backflip**, when the flick points within 60° of straight up. Straight up is a backflip in place; straight across a whole spin with no flip; between, a half spin and a backflip.
- **The trick is set going as the rider leaves,** and lands like one dragged in the air: told by the same moves on a clean landing, and the thumb can add to it with a new drag in the air.
- **The ride sees one intent,** `flick`, whose value is the flick's direction in turns clockwise from straight up (−0.5 to 0.5). In the air, or while a swell carries the rider, it does nothing. The autopilot does not flick, and there is no key for it.

`flickSpeed` is under a full carve's 11 m/s, so a flick across goes about 10 m in a tap's air rather than 13: it can still carry a rider off a narrow ribbon.

## Amendment: higher first jumps, and a flick from anywhere

Added 2026-12-10, after the maintainer rode the feel phase on a phone and asked for a flick on the surface always to jump, and for the first jump of an air to carry twice what the pops in the air do, for a floatier ride.

- **A flick on the surface jumps wherever the thumb came down.** A thumb put down in the air and flicked after landing is a flick too; before, only one that came down on the surface was. The flick's own measure (48 px, 0.4 px a millisecond, 0.3 s) is unchanged.
- **The first jump is twice an air pop.** `popHeight`, a tap's and a flick's, is 3 m (was 2.2), twice `airPopHeight` (1.5 m, unchanged), and a unit test holds the ratio. A full charge, `chargedPopHeight`, rises 4.6 m (was 3.4), keeping its share over a tap. At 100 beats a minute a tap's air lasts about 1.45 s (was about 1.2).
- **Then a little lower.** After riding it, `popHeight` came down to 2.8 m, and the others by the same share: `chargedPopHeight` 4.3 m and `airPopHeight` 1.4 m, so a first jump is still twice an air pop. A tap's air at 100 beats a minute lasts about 1.4 s. At 2.8 m a pop from a gap's floor no longer clears a side about 3.4 m high, so the autopilot learned to climb out by the lower side first (ADR 18).
- **What follows.** A flick across goes about 12 m in its air rather than 10. A shelf a pop below the edge (ADR 18, ADR 19) is now further within one pop, so the course check passes more floors. On the fixture ride's busy scripts the rider now rises up to about 14 m over the floor (was 10.6).

## Amendment: the crouch and the powered window

Added 2026-12-11, from the maintainer's proposal: a charging rider should look like they are gathering themself, and a full charge should be worth having after the landing too.

- **The ride is told the charge as it happens.** A thumb that comes down still on the surface, or Space pressed there, sends `charge` (value 1); moving the thumb sends `charge` 0. The ride keeps the song time it began (`chargeAt`) until the pop, a release, a carve or leaving the surface clears it. Nothing in the simulation reads it: it is there so the crouch is a function of course, song time and state (ADR 7), like the rest of the picture. The autopilot never sends it.
- **The figure crouches as it charges.** From the end of a tap (0.22 s) it sinks, deepest at a full charge (0.6 s), by `chargeCrouch` of its height; it holds there, and past the cap (1.2 s), where lifting pops nothing, it rises again over a moment.
- **A full charge powers the rider.** A pop at full charge (`charge` 1) starts the powered window: through that air and `poweredBars` (2) bars after the landing, then fading along a smoothstep over `poweredFade` bars (1). A bar is four of the song's beats where the rider lands. While powered the carve reaches `poweredCarve` more speed (0.2), grips `poweredGrip` quicker (0.5 more), and the air steers by `poweredSteer` more (0.3). Spins, flips and pops are unchanged, so the tricks told are the same. A new full charge starts the window again.
- **It glows, softly.** A held full charge and the powered window light the rider through the paint pass's focus, the light of the heightened moment (ADR 20) at half its strength, with a soft pale aura laid close round the rider (`GLOW_AURA` 0.7, about the rider's size on screen), breathing slowly on song time (2.6 s a breath, not the beat: ADR 15). With less motion asked for, it does not breathe. The heightened moment, when stronger, wins. As first built the glow was the focus light alone, at a third: on the pale rider it barely showed, since more saturation does little to paper and ink, so the aura was added.
- **Steering while holding** is answered by the window, not by the hold: holding still is the charge, and the steering comes after the release.
- **Hashes.** `chargeAt` and the window's numbers are folded into the state's hash only when set, so a ride without them (every autopilot ride, every replay from before) keeps its hashes.

The depth of the crouch, the length of the window and how much sharper the carve is are starting values, not yet tuned on a phone.

## Amendment: the quaver board

Added 2026-12-11. The board is an eighth note laid flat, so the rider rides a piece of music. It is cosmetic only: handling, the simulation and its hashes are unchanged.

- **Head, stem and flag.** The note's head is the nose, a pale oval tilted as a written note head is, so the pale nose still shows which way the rider faces. The stem is the dark spine the figure stands on. The flag is a dark fin off the tail, out to the rider's right.
- **The flag streams with speed.** At rest it curls forward towards the head, as a written flag does; with speed it turns back about its root, lengthens and lifts a little, like cloth blown back. How far is the pose's `stream` (`src/core/riderPose.ts`): the rider's speed through the air (the song's forward speed, the speed across, and up or down in the air) between `streamSlow` (8 m/s), where it does not stream, and `streamFast` (24 m/s), where it streams fully.
- **One draw still.** The streamed flag is the board geometry's one morph target, set from `stream` each frame, so the board stays a single merged geometry and the after-images of the heightened moment (ADR 20) carry the same board.

## Amendment: the rider's colours

Added 2026-12-11. The player picks what the rider wears in the settings (`riderColour`, one saved setting; `?rider=<colour>` for a ride opened by its address). Cosmetic only.

- **The choices** (`src/core/riderLook.ts`): paper and ink, as before and the default; six solids (coral, amber, lime, teal, blue, violet) on the chest, the arms and the board's stem and flag, darker on the board; match the world, the world's own hue a little past the bass's and a little before it, muted, hues no instrument owns; and tie-dye. The head and the board's nose stay paper, so which way the rider faces still reads.
- **Colour meaning is kept** (ADR 12). A rider's colour keeps 40° (`DRUM_CLEAR`) from the world's drum hue, moved out the shorter way if a solid would fall nearer, and takes at most 0.8 of the drums' chroma, so the drums stay the hottest colour on screen. A coloured rider wears a thin ink outline (an inverted shell pushed out along the mean normal at each point, drawn from inside; two more draws) that keeps it apart from a ribbon of a near colour.
- **Tie-dye** swirls four soft colours (the coral, amber, teal and violet solids, kept clear of the drums the same way) in bands that spiral out from beside the chest, over the shirt and the deck. It is drawn in the rider's own shader and then runs and pools like the rest of the scene in the watercolour pass. It does not move.

## Amendment: the boards

Added 2026-12-11. The player picks the board in the settings (`riderBoard`, one saved setting; `?board=<board>` for a ride opened by its address), beside the rider's colours. Cosmetic only: every board rides the same.

- **The choices** (`RIDER_BOARDS` in `src/core/riderLook.ts`, drawn in `src/render/rider.ts`): the quaver, the default; a vinyl record, a slightly oval disc about 1.9 m long with two grooves, a pale label, a dark spindle hole and a pale shine across the grooves towards the nose; and a waveform, about 2.1 m long, a thin dark spine with seventeen bars across it as a sound's waveform seen from above, quiet at the nose and loudest a little behind the middle.
- **Which way the rider faces still reads.** Each board's nose is pale (the quaver's head, the record's shine, the waveform's first three bars) and a dark fin sits under its tail.
- **Speed shows.** The waveform's one morph target widens every bar by 0.4 (`WAVE_LOUDER`), driven by the same `stream` that streams the quaver's flag, so it grows louder the faster the rider goes. The record has no morph target and does not change with speed.
- **Colours and the outline** apply as before: the deck colour is the record and the waveform's bars, tie-dye swirls over them, and the outline shell is made from whichever board is drawn. Each board is still one draw.

## Amendment: psychedelic

Added 2026-12-11. A tenth choice of the rider's colours, `psychedelic`: the shirt and the deck drift through the hues with song time.

- **The way it drifts** (`driftAt`, `riderDrift` in `src/core/riderLook.ts`): from 40° past the drums' hue round to 40° before it and back, never across the drums' own, once every 36 s (`DRIFT.period`), eased at each end like a pendulum. It moves at most π/36 of its way a second, so nothing jumps (ADR 15), and it follows no beat. The deck is a quarter of a sweep behind the shirt, so the two are seldom one colour. Its colours are the solids' lightness and chroma, kept softer than the drums, and it wears the outline.
- **Drawn** from a table of 64 steps made once for a ride; each frame the renderer eases between two steps into colours it keeps, and the rider's shader paints the shirt and the deck with them (the board and the figure each have their own material, still one draw each). Nothing is allocated.
- **Under less motion it holds still**, at the hue opposite the drums.

## Amendment: a charge survives a carve

Added 2026-12-11. A thumb held still for 0.6 s or more that then moves (a carve) and is lifted pops at the charge it had when it began to move, so a charged carve always becomes a jump when released, flat ground included. Moving the thumb no longer cancels the pop; it still ends the crouch and takes the bar away at once. A thumb that moves sooner (a carve, a flick) pops nothing from the charge, and a flick pops its own way. `carvedChargeFor` in `src/input/rideTouch.ts` gives the charge; a dive cancels it.

## Amendment: helmets

Added 2026-12-12. The rider wears a helmet chosen by the theme, with a setting to go bare-headed: [ADR 35](0035-themed-helmets.md).

## Amendment: the song list first

Added 2026-12-12. Every visit opens on the song list, the first one included: a visitor comes to choose a song, and the built-in test ride was a plain first impression with no way to the list but leaving it. The thumb marks of the first ride move to whichever song the player picks first, which opens on its usual start screen with its title. They show until the carve, the pop and the spin have each been done, or the player leaves that ride; either way they do not come back. The wordless start mark is gone, and `?list=1` is no longer needed.
