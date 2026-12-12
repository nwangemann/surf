# 32. Enhanced terrain: a setting for more to ride

- Status: accepted, 2026-12-12. Amended by [ADR 33](0033-bigger-rails.md): taller ledges, and rails at 2, 4, 6 or 10 m. Amended by [ADR 38](0038-enhanced-is-the-default.md): Enhanced is the default, and Normal is now called Calm.
- Date: 2026-12-12
- Amends: [ADR 26](0026-baseline-terrain.md) (its ledges reach the player, in the Enhanced ride), [ADR 29](0029-downhill-extreme.md) and [ADR 30](0030-downhill-is-the-default.md) (the downhill ride comes in two kinds, chosen in the settings), [ADR 31](0031-upper-rails.md) (a ledge may lie under an upper rail)

## Context

ADR 26 laid a baseline of jumps and ledges through every built ride, so that a mellow song still has things to do. ADR 30 then made the downhill ride the only ride, and the downhill ride replaces the built ride's lifts with its own: a launch each phrase, kickers and jumps between, upper rails after most launches (ADR 29, 31). The ledges did not survive, so the downhill ride's grinds are only its upper rails and the edges a ribbon happens to have, and since a rail follows nearly every launch, a phrase is a launch, a rail and little else. The maintainer asked for the baseline expansion (big jumps, grinds, jumps into grinds) as a choice, with today's ride kept as it is.

## Decision

- **Two kinds of terrain, one setting.** The settings gain "Terrain", with two choices: **Normal**, the downhill ride as it is today, and **Enhanced**. Normal is the default. The choice is kept on the device with the other settings and applies to every ride: the pack's songs, the synthetic songs, the first ride and the player's own songs. The song list's ride in the background stays Normal.
- **Normal does not change.** A Normal ride is the same ride, lift for lift, as before this record.
- **Enhanced is made on load, from the same built ride.** `toDownhill` takes the choice and makes the Enhanced ride from the same built level ride, as it makes the Normal one (ADR 29). No new files are built or stored, and nothing in the compiler, the course format or `checkRide` changes.
- **What Enhanced adds:**
  - **Launches into grinds.** Under each upper rail (ADR 31), a ledge: ADR 26's shape, one ribbon raised, held level and lowered, its sides edges to slide (ADR 17). It starts on the first bar line after the launch's landing side ends, where the rail starts, and is lowered by the start of the next launch's run-in. It stands on the loudest ribbon but one that is fully risen for its whole length, and the rail above may not take that ribbon, so a rider coming down from the launch has two grinds to choose from: the rail in the air or the ledge's edge below. Where no second ribbon stands for its length, or it would hold level for less than 8 m, the phrase stays as in Normal. In nearly every downhill phrase the launch is followed by a rail (ADR 31), so nearly every phrase gains a ledge.
  - **Taller ledges.** A ledge rises `ledgeHeight` 1.2 m (1.5 m since ADR 33), against 0.9 in the built ride, since the downhill ride's ribbons stand about twice as tall (ADR 29's `heightScale`).
  - **Bigger air.** Jumps stand 3.2 m (2.6 in Normal) and launches 5.5 m (5 in Normal). A launch's air time is unchanged, so its gravity is set from the new height as before (ADR 21).
- **The same rules hold.** Every Enhanced lift stands on a bar line, in order, and nothing moves to the beat (ADR 15). The launches and the rails are where Normal has them; only their heights and the ledges differ.

## As built

`toDownhill(course, tuning, terrain)` and `downhillPlan` in `src/core/downhill.ts`; `ENHANCED_TUNING` and `terrainTuning`; the ribbon picker `loudestStanding` is shared with the compiler's ledges (`src/core/compile/lifts.ts`); `UpperStretch.skip` keeps the rail off the ledge's ribbon (`src/core/upper.ts`). Interaction points a minute (every lift and every rail) in the downhill ride, Normal against Enhanced, and ledges against rails:

| Song                | BPM | Normal | Enhanced | Ledges / rails |
| ------------------- | --: | -----: | -------: | -------------: |
| Sunset              | 104 |   12.5 |     17.5 |        14 / 17 |
| Watercolor          |  92 |   11.0 |     14.0 |         8 / 14 |
| Petal Parade        | 118 |   14.2 |     19.7 |        15 / 19 |
| Western Waltz       | 108 |   13.0 |     17.4 |        12 / 16 |
| Blues               |  96 |   11.5 |     16.0 |        13 / 16 |
| Jacuzzi Slow Jam    |  70 |    8.2 |     11.6 |          8 / 9 |
| Euphoric            | 128 |   15.4 |     19.8 |        12 / 21 |
| Hyperpop            | 160 |   19.5 |     28.6 |        21 / 21 |
| Liquid              | 172 |   20.8 |     31.0 |        25 / 25 |
| Drum and bass       | 174 |   21.1 |     31.5 |        29 / 29 |
| Sunrise (synthetic) | 100 |   11.6 |     16.5 |          8 / 9 |
| Rush (synthetic)    | 140 |   16.2 |     23.0 |          8 / 9 |

A ledge holds level for 17 to 30 m in the fast songs and 30 to 160 m in the slow ones. The autopilot rides every Enhanced ride of the pack and the synthetic songs to its end, aloft 40 to 76 % of the time; like the level ride's (ADR 26), it rides the rails but does not grind the ledges.

## Considered

- **An upper rail after every launch.** More grinds, but a railed phrase keeps no kicker or jump (ADR 31), so the ride would lose the ground's lifts it already has. Upper rails stay as they are in both kinds.
- **A third built ride per song.** Doubles what is built and stored, and the player's own songs would need it built too. Making it on load from the built ride is what the downhill ride already does.
- **Bringing back "How wild".** ADR 30 removed the intensity choice after the phone ride; Enhanced is a different axis (what there is to do, not how tall and fast), and keeps one ride per song otherwise.

## Consequences

- There are two rides of each song. Tests that hold the downhill ride's shape hold Normal; Enhanced has its own.
- A frame by its address is Normal unless `?terrain=enhanced` asks for the other.
- Ledges reach the player again, so ADR 26's grind on a raised ribbon is part of the ride for those who choose it.
