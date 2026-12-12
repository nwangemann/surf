# 38. Enhanced is the default, Calm the alternate

- Status: accepted
- Date: 2026-12-12
- Amends: [ADR 32](0032-enhanced-terrain.md) (which kind of terrain is the default, and the names of the two)

## Context

ADR 32 added a second kind of downhill ride, Enhanced, with a ledge under each upper rail and bigger air, behind a setting whose default was the plain ride, Normal. Ridden on a phone, Enhanced is much more fun: there is more to do, and the launches into grinds are the best moments of a ride. A player who never opens the settings should get that ride.

## Decision

- **Enhanced is the default.** Every ride is Enhanced unless the player picks otherwise: a first visit, the first ride that shows the thumb what to do, every song in the list, and a ride opened by its address.
- **The plain ride is now called Calm.** The ride ADR 32 called Normal does not change, lift for lift. It is the choice for a player who wants fewer grinds and smaller air. The settings' "Terrain" row reads **Enhanced** and **Calm**, Enhanced first.
- **Everyone moves to Enhanced once.** A device that kept "Normal" kept the old default, not a choice made against Enhanced in most cases, so a stored `normal` is read as Enhanced. Only `calm`, written once this record is in, keeps a player on the plain ride.
- **The song list's background ride stays Calm.** It rides behind words with the autopilot and no sound (ADR 13): fewer ledges and lower air keep it quiet behind the list.
- **Address parameter.** `?terrain=calm` rides Calm for a ride opened by its address; with no parameter it is Enhanced.

## Consequences

- The default ride has about 40 % more to do a minute (ADR 32's table) and taller air, so a first ride asks a little more of a new player. The thumb marks of the first ride (ADR 13) are unchanged.
- In `src/core` the terrain is `'enhanced' | 'calm'`. `toDownhill` and `downhillPlan` still default to Calm, the base ride that Enhanced adds to; the game, the settings and the address default to Enhanced.
