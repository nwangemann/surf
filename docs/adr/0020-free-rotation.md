# 20. Free rotation

- Status: accepted, 2026-12-10; built. Amended by [ADR 22](0022-steering-in-the-air.md): a flick or drag in the air also nudges the rider its way, more the harder the swipe, and the flick's pace is read in both modes. Amended below: a drag on the turn that grows the longer it is left alone (a trial)
- Date: 2026-12-10
- Amends: [ADR 13](0013-free-ride.md) (the flick), [ADR 16](0016-tricks.md) (spins, flips, landing)

## Context

Today every rotation in the air has a target. A drag across asks for a spin and a drag up or down for a flip, both measured in turns from where the thumb came down. A flick on the surface (ADR 13, the flick) picks a preset trick from its direction: none, a half spin or a whole spin, with or without one backflip. The rider turns towards the target at `spinFollow`. On landing, the rider straightens to the nearest half turn and comes upright, and a landing more than 0.07 of a turn off straight sheds sideways speed.

The maintainer asked for something looser. The flick's own direction and speed would set the rider turning, with no preset motion. The rider would turn freely in that direction at that rate, with nothing slowing them, until a new pop takes over or the surface comes near. Close to the surface, within a buffer, the rider is settled reliably, smoothly and always the same way into a pose to ride on from. They chose:

- **Air drags still steer the rotation.**
- **A speed limit**, with a stylised, heightened-reality look when the thumb asks for more than the limit, growing with how far past it the rider is pushed.
- **No landing penalties.** The settle brings every landing in straight, and nothing costs speed: just flow.
- **A setting:** free rotation, or today's tricks.

## Decision

### A setting, part of the ride

- **`rotation: 'free' | 'tricks'`** joins the player's settings (`src/core/settings.ts`), shown in the settings dialog as "Spins: free / set". New players get `free`; `tricks` is today's behaviour, unchanged.
- **It is part of the ride, not just the input.** The ride is created in one mode (an option to `createRide`) and keeps it for the whole song, so a replay rides the same way. A change of setting applies at the next ride, never part way through one.
- **The autopilot rides `tricks`.** Its spins and flips are targets; free rotation would turn them into pushes it was not written for. The rides behind the song list and the autopilot's tests are unchanged.

### Turning freely

- **Rotation has a rate.** In free mode the ride's state holds a spin rate and a flip rate (turns a second) beside the spin and flip themselves. In the air, nothing slows them: each step adds rate × step to the angle.
- **A flick sets the rate from its direction and speed.** The flick intent carries the flick's speed as well as its direction. Its sideways share sets the spin rate, its upward share the flip rate (up is a backflip), and how fast it was sets how fast: from about one turn a second at the slowest flick (0.4 px a millisecond) rising with the flick's speed. The throw across is as today (`flickSpeed` × the sideways share).
- **A drag in the air pushes the rotation.** A drag across adds to the spin rate in its direction, a drag up or down to the flip rate, by the thumb's travel: a drag the other way slows the turn, stops it, or turns it back. A grab and a float are as today.
- **A new pop takes over.** A flick in the air sets a new rate in place of the old one, and pops off nothing if a pop in the air is left (ADR 16); with none left it only sets the rate. A plain tap's pop in the air keeps the rotation going.

### The speed limit and the heightened moment

- **A limit you can see.** The rate the rider is drawn turning at is capped at `spinMax` (about 2.7 turns a second, so the figure can still be read at 60 frames a second). The rate the thumb asks for is kept as well, uncapped, up to a ceiling.
- **Past the limit, the moment heightens.** How far the asked rate is past the cap is an overspin share, from 0 at the cap to 1 at the ceiling. The game answers it on a continuous scale, never in steps (ADR 15). Rising with it:
  - after-images of the rider at the angles it just passed through, from a fixed pool so nothing is allocated;
  - a blur of the board's edge and motion lines along the turn;
  - the paint pass saturating and blooming around the rider, the sky pulling in a little (a narrower field of view);
  - near the top, a halo of light and a held high note in the ribbon's voice that resolves on landing.
- **Song time is not slowed.** The song is the only clock (ADR 4): the heightened moment is drawing and sound, not a slow motion of the ride.
- **Less motion** (the motion setting) keeps only the light and the note, with no after-images, blur or pull of the view.

### The settle

- **It starts by time to contact, not by height.** Each step in the air the ride predicts when the rider will meet the surface under them, falling under the air's gravity. When that is within `settleTime` (about 0.4 s), the settle begins. It then runs to the end, unless a pop in the air lifts the rider out again, which ends it and lets the rotation run on.
- **It turns on, never back.** The settle picks the landing pose ahead of the rider in the way they are turning: the next half turn of spin (forwards or backwards are both fine to ride) and the next whole flip. It picks the one about rate × `settleTime` ÷ 2 ahead, so that the rider slows evenly into it and never speeds up or turns back. Spin and flip settle together.
- **A smooth curve.** From the angle and rate at the start to the pose at rest at the predicted contact, along a cubic curve, so there is no snap at either end.
- **If the surface comes sooner** than predicted (a swell rising, a ribbon's side), the rider lands where they are and the settle carries on, on the surface, over what was left of its time. Nothing is judged.
- **Deterministic.** The prediction, the chosen pose and the curve are part of the ride's state and its hash, from the same arithmetic in every engine.

### Landing

- **No landing penalties in free mode.** No crooked landing (it cannot happen) and no hard landing: a landing costs no speed however fast it came down. The landing's sound, light and splash still grow with how hard it was.
- **The world still answers the trick.** On landing, the moves the air held are told as now: a move for each half turn of spin and each whole flip actually turned, and each pop in the air. Overspin adds no moves; it has already had its answer.
- **`tricks` mode keeps today's landing** rules, crooked and hard landings included.

## Considered

- **Free rotation for everyone, no setting.** The maintainer asked for both. The preset tricks stay as a choice, and as what the autopilot rides.
- **Slowing the spin in the air** (friction). Asked against: the turn is meant to be frictionless until something takes over.
- **Settling by height** above the surface. A fall from the bowl's lip and a hop off a ribbon would settle over different lengths of time, so the settle would look different each time. Time to contact makes it look the same.
- **Settling to the nearest pose, either way.** At speed the nearest pose can be behind the rider, which reads as a rewind. Rejected for the pose ahead.
- **Slow motion when overspinning.** It would break the song as the only clock (ADR 4). The heightened moment is drawn and heard instead.

## Consequences

- A ride's state gains the rates, the asked rates and the settle; the hash and the replay format change. Recorded hashes in tests change for free mode only; `tricks` mode rides as before.
- The flick intent carries one more number. Older logs (the fixture's scripted rides) are read as a flick of the slowest speed.
- The renderer gains the after-image pool and the overspin's effects; `npm run measure` checks they cost little.
- How fast a flick turns, the cap and the ceiling, the settle's length and the heightened moment's reach are starting values, not yet tuned on a phone.

## As built

**(a) The setting, the rates and the flick's speed.** `Settings.rotation` is `free` (the default) or `tricks`; the game passes it to `createRide(course, surface, tuning, rotation)`, which sets `ride.free`. The autopilot and the song list's preview always ride `tricks`. A ride opened by its address takes no settings, so it rides free.

- The flick's speed travels as its own intent, `flickPace` (pixels a millisecond), sent just before the `flick`, rather than as a second number on the flick: the log keeps one value an intent. A flick with no pace before it, as in older logs, is taken at the slowest a flick can be (0.4 px/ms). A ride of set tricks ignores the pace and keeps no trace of it.
- `flickRates` turns direction and pace into rates: the sideways share spins and the upward share flips backwards, at `flickTurn` (2.2) turns a second for each pixel a millisecond, the two together no faster than `spinCeiling` (7). The rider is drawn turning no faster than `spinMax` (2.7) turns a second together.
- In free mode, in the air, a drag pushes the rates by `dragPush` (2) for each turn of travel, kept under the ceiling, and a flick sets new rates and pops off nothing while an air pop is left and the rider is not about to land. On the surface, an edge or a swell the turning stops.
- The rates and the pending pace are in the state and the hash. The hash folds them in only when one is nonzero, so the hashes of rides of set tricks are unchanged.

**(b) The settle and the landing.** Each step in the air, a free rider who is turning or off a pose and has got clear of the surface is checked for time to contact: falling under the pull of this step (air gravity, a dive or a float) to the surface under them now. Within `settleTime` (0.4 s) the settle begins, over exactly that time.

- `poseAhead` picks the target: the pose (half turns of spin, whole flips) nearest half the way the drawn rate would carry the rider over the settle, moved one pose on if it is less than a third of that way ahead. `settleAngle` is the cubic from the start angle and rate to the pose at rest; its speed is (1 − u)·T·v₀·(1 + u(6k − 3)) for a target k·v₀·T ahead, which keeps the sign of v₀ for k ≥ ⅓, so it never turns back.
- A free landing costs no speed and is never crooked. If no settle was under way (the surface came first, or a hop that never got clear) one begins on touching down, over `settleTime`, and runs on, on the surface. The moves told are those of the settle's pose. The land happening still carries how hard it was.
- A pop, on the surface or in the air, ends a settle; the rates run on. An edge slide's catch ends it and the edge takes the heading over; a swell's carry ends it and eases the rider to its pose.
- The settle's start, length, start angles and rates and target pose are in the state, and in the hash while one is under way.
- A flick straight across or straight up gives the other rate exactly none, not rounding noise, so the settle does not finish a turn that was never asked for.

**(c) The heightened moment.** `overspinShare` is how far the rates ask past `spinMax`, 0 there to 1 at `spinCeiling`. `overspinAt` follows it while the rider turns freely; a settle records it at its start (`settleOver`, drawing and sound only, left out of the hash) and it fades along a smoothstep to nothing as the settle ends, so it has gone by the time the rider is straight on the surface, with no jump at the landing.

- Four after-images from a fixed pool, each 1.4 steps' turn behind the last, come in one after another as the moment grows. Pale arcs, fading along their length, trail the board's nose and tail through a spin and the head and feet through a flip. The board's edge is not blurred: the after-images and arcs carry that.
- The paint pass saturates and blooms the colour round the rider, and from `overspinFrom` (0.55) of the way up a ring of light stands round them, in a light of the song's hue. The view narrows by up to 7 %.
- From the same point a held note, a step above the top of a trick's run in the voice of the last ribbon ridden, rises to a gain of 0.05 at the ceiling and follows the moment, so it fades into the landing's own note.
- Less motion leaves out the after-images, arcs and the narrowing; the light, halo and note stay.
- Looked at in frames of a flick on the fixture ride. A flick in a browser test reaches about a third of the scale, so the top was looked at with the share scaled up for the look only.

**(d) The setting in the dialog, tested and measured.** The settings dialog shows "Spins" with two choices, Free and Set (`tricks`), beside motion. The game's view carries the mode the ride was made in, and `main.game` shows it as `data-rotation`, so a test can tell the setting reached the ride.

- A browser test chooses each mode in the dialog, reloads to see it kept, opens a song from the list, checks the ride's mode, and rides a flick up and across: it pops, and the rider comes down and rides on. A third run does the same in free rotation with less motion.
- Less motion was looked at in frames of the same flick, with the share scaled up for the look: with full motion the after-images and arcs trail the rider; with less motion only the ring of light and the halo show, and the rider lands straight in both.
- `npm run measure` at a phone's pixels: the autopilot rides set tricks, so it shows the hidden pool costs nothing (19 draw calls at most, 52,700 triangles, every frame on time). With the heightened moment forced to full strength for the whole run, the after-images and arcs add 19 draw calls (38 at most) and about 2,000 triangles; every frame was still on time and drawing time did not move (10 ms median at that size).

## Built in four parts

- (a) The setting and the ride option; rates in the state; the flick carrying its speed; free turning, drags as pushes, a flick in the air; unit tests.
- (b) The settle and free mode's landing: any rate lands straight, never turning back, the same at every frame pacing; unit tests.
- (c) The overspin's look and sound, on a continuous scale, with less motion; frames looked at.
- (d) The settings dialog, a browser test of both modes, the docs (architecture, changelog); `npm run measure`.

## Later tuning

A rider's rotation was made more fluid and floaty: a flick turns the rider more slowly (`flickTurn` 2.5 to 2.2, `spinMax` 3 to 2.7, `spinCeiling` 8 to 7), the air hangs a little longer (`airGravity` 0.65 to 0.6, ADR 16) and a landing settles over more time and a slower turn (`settleTime` 0.3 to 0.4 s, `spinSettle` 8 to 6.5).

## Amendment: a drag that grows with time (a trial)

- Date: 2026-12-12

The maintainer asked to try, in place of a turn that runs on unslowed, "a very subtle drag effect on rotation that gradually increases with time (very very slight at first, gradually more when left in free rotation)". This reverses "Slowing the spin in the air" under Considered, as a trial.

- **The drag grows with time left alone.** The ride keeps how long the rates have run since a flick last set them or a drag last pushed them (`turnFor`, seconds). Each step the drag takes a share of both rates: `turnDrag` + `turnDragGrow` × `turnFor` a second. With 0.02 and 0.25 the turn loses about 1 % in its first fifth of a second, 4 % by half a second, 13 % by one second and 42 % by two, and a long launch's air of three seconds ends at about a third of the rate it started with. A unit test holds the shape: barely slowed at first, each later stretch slowed more, never turned back, and the same every time.
- **A flick or a push starts it again.** Either sets `turnFor` back to 0, so a rider who keeps working the turn keeps it; touching a surface stops the turn as before.
- **The settle is unchanged.** Once a settle begins it follows its own curve from the rate the drag left, to the pose ahead; the drag does not run during it.
- **The counter is unchanged.** It counts the turns the figure makes, which the drag only slows.
- **Off by setting both to 0.** The two values are in the ride's tuning (`?tune=1`), so the trial can be turned off or strengthened while riding. `turnFor` is in the state and in the hash with the other free-rotation numbers.

## Amendment: a held thumb steadies the turn

- Date: 2026-12-12

The maintainer asked that "pressing and holding on the screen when rotating in the air should act as a 'stabilizing' point, gently slowly rotation to a primed for landing and stable forward motion point".

**How the hold is shared.** The one thumb held still in the air means nothing today. A still thumb charges a pop only on the surface (ADR 13), and the grab and the slowed fall belong to a second finger, or to Space, held in the air (ADR 16, 17). So the thumb's still hold in the air becomes the steadying, and the rest keep their meanings:

- **A thumb put down in the air and held still** past a tap (`CHARGE_TIME.tap`, 0.22 s) steadies the rider until it moves or lifts. A quick touch is still a pop off nothing, and a thumb that moves still drags or flicks. Lifting a steadying thumb pops nothing, as a resting thumb's lift does now.
- **A thumb put down on the surface** is a charge, and stays one if the rider leaves the surface while it is held.
- **A second finger** (or Space) held in the air is still the grab and the slowed fall, and its press is still a pop off nothing. It does not steady.
- **Free rotation only.** In a ride of set tricks (`tricks`) the hold does nothing new.
- **At a desk** F held in the air steadies.

**What steadying does.** While the hold lasts and the rider is in the air with no settle under way, each axis is drawn by a critically damped spring, at `steadyRate` (4 a second), towards a pose ahead of it. Spin aims at a whole turn, so the rider faces forward; flip aims at upright.

- **The pose ahead, by the short way.** The pose is the nearest whole turn at least rate ÷ `steadyRate` ahead in the way the rider is turning. From there a critically damped spring neither overshoots nor turns back. A rider barely turning goes to the nearest pose, at most half a turn away, either way.
- **Gently.** A second after the hold begins the rider is within about a twentieth of a turn of the pose and turning at about a fifth of a turn a second, or within a tenth and a third of a turn a second when the pose was a whole turn further on. A rider at rest half a turn off turns to the pose at no more than three quarters of a turn a second. Once within a thousandth of a turn and barely turning, they are set on the pose and stop.
- **The drag rests.** The grown drag (the amendment above) does not run while steadying. The spring's speed is the rate, at no more than is drawn, so the heightened moment fades from where it was to nothing over two time constants of the spring, rather than vanishing at the touch.
- **The settle still lands.** When contact is near, the settle begins as before, from wherever the steadying has brought the rider, and brings them exactly to its pose. A rider steadied in time is already on a forward pose, so the settle has nothing left to do. Released, the rates run on from where the spring left them, with the drag starting again.
- **Deterministic.** Whether the hold is on, and when steadying began, are in the state and its hash. The hash folds them in only while either is set, so other rides keep their hashes.

## Considered for the steadying

- **The hold as a grab** while turning and a steadying once still. The one thumb's still hold in the air was free, and the grab already has its own finger, so nothing needed sharing by time.
- **Easing the rates to zero alone**, with no pose. The rider would stop at whatever angle they had, often sideways, and the settle would still have to twist them at the last moment. Aiming at a pose gives "primed for landing".
- **Aiming at either straight pose**, backwards included, as the settle does. Asked against: "stable forward motion".
