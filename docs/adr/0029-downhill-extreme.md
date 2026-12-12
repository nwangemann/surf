# 29. Downhill Extreme

- Status: accepted, 2026-12-11. Superseded in part by [ADR 30](0030-downhill-is-the-default.md): the downhill ride is no longer a mode but how every song is ridden, and it lost the name Downhill Extreme. What the ride is, its camera and its rotation counter stand. Amended by [ADR 31](0031-upper-rails.md): upper rails after launches, and no kicker or jump in those phrases. The rotation counter amended on 2026-12-12 (below): it counts the figure's own turning, from one whole turn, and sits in the top corner by the charge bar. Amended by [ADR 32](0032-enhanced-terrain.md): the downhill ride comes as Normal or Enhanced.
- Date: 2026-12-11
- Adds a second way to ride a song. The normal ride (ADR 13, 14, 21, 26, 27) is unchanged.

## Context

Ridden on a phone, much of a normal ride is calm: the ribbons follow the sound, lifts are rare (at most two launches a song, a kicker where a section rises, a jump only after a long bare stretch), and the path stays level. That restraint is the design of the normal mode. Downhill Extreme is a separate mode that asks how wild a ride of the same songs can get while the camera stays steady and the field of view stays reasonable.

## Decision

- **A mode, not a new song.** Downhill Extreme reuses a built ride of a song (its sound, beats, sections, layers and ribbons) and transforms it on load (`src/core/extreme.ts`). Nothing new is built or stored. It is picked from its own group in the song list, or opened with `?extreme=1`.
- **Always downhill.** The path is pitched down for its whole length: about 10° in calm sections and up to about 20° in peak ones, eased between them, with long rollers on top. Pitch is the spine's (it was always allowed by the course format), so the world, the sea and the camera tilt together; the simulation works in the path's own frame and does not see it, so the song still sets the forward speed (ADR 4).
- **Sweeping turns.** A slow S-curve is added to the path's heading, a full swing every four bars, so the path banks hard one way and then the other (`bankGain`, `bankMax` raised).
- **Lifts everywhere.** The course's lifts are replaced: a launch at the start of each four-bar phrase, taller and with longer air in louder sections; on the bars between, kickers and jumps alternating, each kept clear of the last landing. The music still places them (bars, phrases and section tiers), and nothing is random.
- **Bigger terrain.** The extreme tuning makes every shape taller and steeper, peak sections deeper, and the floor's ramps taller and closer together.
- **Camera.** It sits further back and higher, rolls a little more with the bank, and widens a little more in a launch's air. The field of view stays within a few degrees of the normal mode's. In a launch it rises with nearly all of the rider's height (`launchCameraFollow` 0.95) and draws back only as far as the normal mode does: a downhill landing falls away under the rider, so a camera that followed less left them small at the top edge of the screen. Because the world, the land and the camera all tilt with the path, a camera aligned with the slope makes a downhill look like a level ride seen from a tilted head, with the true horizon hidden behind the land. So the camera follows only part of the path's pitch: its look is raised by `cameraLevel` (0.4; 0 in the normal mode) of the path's drop between it and the point it looks at, and the ground ahead is seen to fall away. More than that pushes the rider towards the bottom of the screen and fills the top with sky.

## Consequences

- The normal mode, the built rides, the goldens and the autopilot's normal rides are unchanged.
- An extreme ride is a pure function of the built ride, so a frame is still a function of course, song time and state (ADR 7), and `?t`, `?freeze` and `?bot` work with it.
- Extreme rides are not checked by `checkRide` (whose rules are for the normal mode); a unit test has the autopilot ride one to the end.

## Amendment: the rotation counter

- Date: 2026-12-11
- Amends, for Downhill Extreme only: [ADR 13](0013-free-ride.md) (nothing on screen but the pause button and the song's line; no numbers) and [ADR 16](0016-tricks.md) (tricks are not counted or shown as numbers).

### Context

In an extreme ride the airs are long enough for a flick to turn the rider many times over. The maintainer asked for a cartoony counter that counts up quickly when one air holds a lot of spins or flips, as part of this mode's experiment in how wild a ride can feel.

### Decision

- **Extreme rides only.** The normal mode keeps ADR 13's screen and ADR 16's rule: nothing is counted or shown there.
- **Whole turns in one air.** The count is the whole spins plus the whole flips made since the rider left the surface, measured from the pose they left in (`src/core/turnCount.ts`). It reads the ride's state, so a replay or `?bot=1` counts the same way. It never goes down within an air, even while free rotation's settle (ADR 20) eases the rider into a landing pose.
- **Shown from 2.** Below two whole turns nothing shows. From two it counts on screen, ticking with each new whole turn as it is made, each tick a quick squash-and-stretch pop.
- **Gone on landing.** On landing the last count fades out over about 0.7 s of song time, then the screen is clear. The next air starts from nothing.
- **Never kept.** Nothing is added up across airs, stored, graded or compared: there is no score and no best. It is a flourish on the moment, like the heightened moment of ADR 20, and sits above the rider so the two do not overlap.
- **Outside the frame loop.** The count is part of the game's view, published when it changes; the overlay is plain HTML and CSS over the canvas, and the frame loop allocates nothing for it.

## Amendment: the counter counts the figure's turning

- Date: 2026-12-12
- Amends the rotation counter above: what is counted, when a count begins and ends, and the first count shown.

### Context

Ridden, the counter fell far behind what the rider was seen doing. It began late, began again partway through an air, and counted far fewer turns than the figure made. Traced on the fixture ride, there were three causes. The downhill surface rolls under the rider, so a rider between airs touches and leaves it every few frames; each touch began a new air, and the count started again from nothing (49 times in one sequence of set tricks, 9.5 turns drawn, the count never above 1). A pop or a catch on a surface began a new air the same way. And the count was the distance from the pose the air began in, so a free turn flicked one way and then back cancelled itself.

### Decision

- **The figure's own turning.** The count is the turn the figure is drawn making, spins and flips each added up along the way they went, whichever way that was: two turns to the right and three back are five. It is read from the angles the rider is drawn at, after each frame, not from the ride's airs, so skims, pops in the air, rails and landings neither restart it nor cancel it.
- **A run, not an air.** A count begins when the figure starts to turn and goes on while it turns. It is over once the figure has been still for 0.3 s on a surface; still in the air, it holds. Then the last count fades out over 0.7 s as before, and the next turn starts from nothing.
- **Shown from 1.** Each whole turn shows as it is made, the first included. A turn eased to within about 7° of whole counts as made, since set tricks ease the figure towards a whole turn without quite reaching it.
- Unchanged: it is never kept, it sits above the rider, and it is outside the frame loop.

## Amendment: the counter in the corner

- Date: 2026-12-12
- Amends where the rotation counter sits ("sits above the rider", above).

Above the rider, the count was large and in the line of sight, over the ribbons the rider is heading for. It now sits in the top corner on the thumb's side, just inside the pop's charge bar and below the pause button, clear of both, and is drawn smaller (about two thirds of its old size). Left-handed, it moves to the other corner with the bar and the pause button. It still pops with each whole turn and fades once the run is over; it no longer overlaps the rider at any height of an air.
