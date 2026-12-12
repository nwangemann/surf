# 22. Steering in the air, and a carve that follows the thumb

- Status: accepted, 2026-12-10; built
- Date: 2026-12-10
- Amends: [ADR 13](0013-free-ride.md) (steering waits for the surface; the travel a thumb makes in the air is taken out of the carve; a flick in the air), [ADR 20](0020-free-rotation.md) (what a flick in the air does)

## Context

Today the air holds the sideways speed the rider left with. A drag in the air spins (and in free rotation pushes the spin), and its travel is taken out of the carve so the rider lands carving as they left. A flick on the surface throws the rider its way, but a flick in the air only sets a new turn. At full carve a pop's air carries a rider about 13 m across, wider than most ribbons, and nothing in the air can shorten or lengthen it.

On the surface the carve is measured from where the thumb came down: a full carve is a drag of 14% of the screen's width. A thumb that has gone past a full carve and wants to turn back must first travel back over all the ground it went past before the carve lessens at all.

The maintainer asked, after riding it on a phone: "Some steering in the air based on any horizontal or diagonal motion in the flick would help a lot. More fluid and responsive control over horizontal positioning in general would be ideal."

The maintainer decided, 2026-12-10, that one gesture in the air does both, in their words: "Sharing that gesture is intentional, there will be a trick along with a small directional adjustment (or larger if there's a higher intensity swipe)." So in the air a drag or a flick does its trick (the spin, ADR 20) and also nudges the rider's sideways direction, by an amount that grows with the swipe's intensity: small for a gentle swipe, larger for a hard one.

## Decision

### A flick in the air nudges the rider its way, more the harder it is

- **A flick in the air moves the sideways speed towards the flick's throw,** `flickSpeed` times its sideways share, at once, by a share that grows with the flick's pace: `airFlickMin` (about a third) of the way for the slowest flick, all of it for a hard one (`airFlickPace`, 2 px a millisecond, and faster). A gentle flick is a small adjustment; a hard one throws as one on the surface does. A flick straight up slows the drift, and a hard one stops it; one up and to the left sends the rider left.
- **It never slows a rider already going faster its way.** A flick to the right while the rider flies right faster than it would throw them keeps their speed.
- **In both rotation modes.** In free rotation the flick also sets the turn and pops off nothing while an air pop is left, as before (ADR 20). With set tricks it steers and does nothing else, as before it did nothing.

### A drag in the air steers too, more gently

- **The thumb's sideways travel in the air nudges the sideways speed.** The air keeps a wanted sideways speed. It starts as the speed the rider left with; each change in the carve the thumb asks for while in the air moves it by that change times `airSteer` (about half) of a full carve's speed, and the rider's sideways speed closes on it at `airGrip` (about 5 a second), far softer than the surface's 14. It never passes a full carve's speed unless the rider was already faster.
- **Only movement counts, not where the thumb is.** A thumb held still from the surface into the air changes nothing; a thumb put down in the air starts from where it lands. So touching the screen in the air never brakes the rider.
- **The drag still spins,** as the maintainer chose in ADR 20 and decided again here: the same drag across turns the rider (pushes the turn in free rotation) and steers them, more the further it goes. Spinning the way one steers is what a rider's body does anyway.
- **The carve no longer forgets the air.** The thumb's travel in the air stays in the carve, so a rider who drags right in the air lands carving right. The thumb's place is the carve on the surface and in the air alike.

### A carve that follows the thumb

- **The carve's centre follows a thumb that has gone past a full carve.** Dragging beyond a full carve drags the centre with it, so turning back lessens the carve at once, and a full carve the other way is always a drag of twice 14% of the width at most, from anywhere. A thumb that stays within a full carve works exactly as today.
- **Input only.** The ride sees the same carve intents; the autopilot, which sends carves directly, is unchanged by this part.

## Considered

- **Steering the air by where the thumb is, as on the surface** (the carve's absolute value pulling the sideways speed in the air). A thumb put down in the air at its centre would ask for no sideways speed and brake the rider. Rejected for steering by change.
- **Drags in the air only steer, and only flicks spin.** Cleaner, but it takes back the maintainer's choice in ADR 20 that air drags still steer the rotation, and the maintainer decided the sharing is intended.
- **A flick in the air always throwing at full speed.** First drafted so; the maintainer asked for a small adjustment from a gentle swipe and a larger one from a hard swipe.
- **Full surface grip in the air.** It would make the air a second surface and the pop's throw meaningless; a softer grip keeps the arc readable and still lets a rider land on the ribbon they aim at.
- **A higher grip when the carve turns back** (a reversal boost). Not built: the following centre answers most of "responsive", and `grip` can be raised from the tuning panel.

## Consequences

- The ride's state gains the air's wanted sideways speed; it is in the hash. Scripted rides that carve in the air ride differently from before, and so may the autopilot, whose carves in the air now steer it a little towards the line it was already aiming for.
- `airSteer` and `airGrip` join `RIDE` and the tuning panel. `airSteer: 0` with no flick in the air is the old air.
- How much authority the air has, and the spin coupled to the steering, are starting values, not yet tuned on a phone.

## As built

- **The ride** (`src/core/ride.ts`). The state's `airWant` is the sideways speed the air steers towards. Wherever the air is not steering (on the surface, within `skim` of it, on an edge, on the bowl's skin) it is set to the rider's sideways speed each step, and the lip, the edge of the world and a side flown into set it with the speed. Clear of the surface the sideways speed closes on it at `airGrip` (5 a second). A carve intent in the air from a thumb already down moves it by the carve's change × `airSteer` (0.5) × `carveSpeed`, never past `carveSpeed` unless it was already beyond; the first carve of a thumb put down in the air only marks where it starts. A flick in the air moves the sideways speed `airFlickShare` of the way to `flickSpeed` × its sideways share (0.3 at the slowest flick, 0.4 px a millisecond, rising evenly to 1 at `airFlickPace`, 2 px a millisecond), unless the rider is already faster its way, and sets `airWant` to the result; in free rotation it then sets the turn and pops as before. The flick's pace is now read in both rotation modes (with set tricks it only steers), so a ride of set tricks keeps it until the flick, as free rotation does. `airWant` is in the hash.
- **The input** (`src/input/rideTouch.ts`). The carve is sent in the air as on the surface, from the thumb's whole travel, measured from a centre that `followCentre` drags along once the thumb is more than a full carve (14% of the width) from it. The spin and flip intents are unchanged. A flick and its pace are held back in the song's lead-in, as a pop and a dive are (`rideGame.intent`).
- **Tests.** Unit tests hold that a still thumb keeps the air's speed, that a change of carve steers softly towards half a carve's speed for each whole carve, that a thumb put down in the air does not brake, that the air never steers past a full carve, that a flick in the air nudges a gentle flick's share and throws a hard one in full, with a flick between in between (straight up slows the drift or, hard, stops it; up and left sends the rider left) and never slows a faster rider, and the centre's following. The determinism tests pass unchanged. A browser test pops with a tap and flicks left in the air, and the rider goes left. The autopilot, whose carves in the air now steer it a little, still passes its tests on the fixture and built rides.

## To be built

- (a) The ride: the wanted air speed, steering by the carve's change, a flick in the air throwing in both modes; unit tests; determinism still holds.
- (b) The input: the carve keeps the air's travel, the centre follows the thumb past a full carve; unit tests. A flick in the lead-in is held back like a pop.
- (c) The autopilot's rides still cross and finish; a browser test of a flick steering in the air; docs (ADR 13 and 20 pointers, architecture, changelog).
