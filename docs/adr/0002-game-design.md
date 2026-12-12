# 2. The game

- Status: accepted; amended by [ADR 13](0013-free-ride.md): a pure ride with no score, flow, stars or hazards, on one ribbon of surface for each playing instrument
- Date: 2026-12-09

## Context

The project needs one clear statement of what is being built before any system is designed around it.

## Decision

A portrait, one-thumb rhythm surfer. The player rides a ribbon of water that winds through a painted, psychedelic landscape. Forward motion is constant and belongs to the song; the player carves left and right, jumps, floats and dives. Everything on the wave (ramps, droplets, rings, rails, rocks) sits on the song's beat grid, so playing well feels like playing along.

- **Session:** one song, 2 to 4 minutes. No endless mode in phase 1.
- **No fail state.** A hit breaks the combo and drains a **flow meter**; low flow muffles the music (low-pass filter) and drains the colour. The song always finishes. Dying mid-song is the worst outcome in a music game, and a filter is nearly free.
- **Scoring:** pickups × flow multiplier, plus timing bonuses for jumps and landings on the beat. Stars are set as a share of the bot's best score (ADR 0007), so thresholds calibrate themselves for every course, including generated ones.
- **Phase 1** ships 10 library songs × 3 difficulties. **Phase 2** adds the course creator for the player's own audio files.

## Consequences

The song always finishes, so difficulty has to come from score and flow, not survival. Endless play is out of scope for the first release.
