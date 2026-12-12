# 27. The floor is a path

- Status: accepted, 2026-12-11
- Date: 2026-12-11
- Amends: [ADR 18](0018-shelves-between-ribbons.md) (the return is removed), [ADR 19](0019-the-bowl.md) (a more launchy, condensed bowl)

## Context

ADR 18's return carried a rider who had been off every ribbon for 2.5 s back onto the nearest ribbon. Riding it on a phone, the maintainer found a world that moves the rider unasked takes the ride out of their hands: the floor is somewhere to be, and leaving it should be the rider's choice.

## Decision

- **Nothing moves the rider unasked.** A rider left on the floor stays there until they carve or jump back, for as long as they like, and is never penalised. The return, its tuning (`returnAfter`, `returnTime`, `returnRise`, `returnLift`, `returnInset`, `returnLanding`), its state and its happening (`RIDE_FX.carry`) are gone. The ride still counts the seconds off every ribbon (`offFor`; time up the wall and in a launch's air is not counted).
- **The world helps by offering ways back.** Once the rider has been on the floor more than `floorRampAfter` seconds, ramps grow in the floor area ahead of them, angled towards the nearest ribbons, over about a second, and fade again when the rider is back on a ribbon or the ramps have passed. They are shapes to ride or ignore: they never push or steer. As built: after `floorRampAfter` 1.5 s off every ribbon, ramps `floorRampHeight` 1.4 m high and `floorRampLength` 8 m long stand every `floorRampSpacing` 20 m from 10 m ahead of the rider, 3.5 m either side of where the rider was (when there are risen ribbons both sides, centred on the middle of the open floor between their nearest edges and no wider than half that gap, so the ramps read in a narrow gap; `rampX` and `rampHalf` in the state), higher on the side away from the ribbons. They grow over 1 s, fade over 0.8 s once the rider is on a ribbon, and fade in with distance ahead and out behind. Their presence is a function of the ride state's floor time, so a frame stays a pure function of course, song time and state (ADR 7).
- **A more launchy bowl.** The floor and the half-pipe walls at the extreme ends are angled more steeply and curved tighter so they send the rider back towards the centre, and the scene is condensed a little (narrower floor, ribbons closer). As built: `wallRadius` 6 → 5, `wallLip` the sine of 70° → of 75°, `acrossLimit` 26 → 25 m. The wall's foot stays at about 20.2 m (was 20.4), so the ribbons keep their room, and the wall is 4.8 m across and 3.7 m high (was 5.6 and 3.9). Condensing further (24 m and under) pressed the ribbons' gaps below `ribbonGap` on three wide ribbons.

## Consequences

- The autopilot already rejoins ribbons by its own steering; its rides and the golden rides hold.
- Tests of a rider left alone now assert that they stay put.
