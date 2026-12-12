# 30. Downhill is the default

- Status: accepted, 2026-12-11. Amended by [ADR 31](0031-upper-rails.md): upper rails after launches, and no kicker or jump in those phrases. Amended by [ADR 32](0032-enhanced-terrain.md): a setting chooses Normal (this ride) or Enhanced (a ledge under each upper rail, bigger air).
- Date: 2026-12-11
- Supersedes: [ADR 29](0029-downhill-extreme.md)'s framing of the downhill ride as a separate mode with its own name and its own songs. ADR 29's description of the downhill ride itself (the descent, the turns, the lifts, the terrain, the camera, the rotation counter) stands.

## Context

ADR 29 added Downhill Extreme as an experiment beside the normal, level ride: four songs listed again in their own group, ridden downhill at the wildest intensity. Ridden on a phone, the downhill ride was found far more fun than the level one, which is calm for most of a song.

## Decision

- **Every song is ridden downhill.** The downhill ride (`src/core/downhill.ts`: the path pitched down with rollers, banked S-curves, a launch each phrase with kickers and jumps between, the taller terrain and its camera) is how every song is ridden, in every theme: the pack's songs, the synthetic songs, the first ride and the player's own songs. It has no name of its own; it is simply the ride.
- **One intensity.** A downhill ride is built from the song's wildest built ride (intensity 2), as ADR 29's mode was. The "How wild" choice leaves the song list and the saved settings. The three built intensities stay (the compiler, `checkRide`, the goldens and the own-song review are unchanged): the downhill ride reads one of them.
- **No level rides.** Sunset, Watercolor and Blues were first kept as a small group of level rides below the songs, ridden as before ADR 29 at intensity 1 and opened directly with `?level=1`, for comparison (amended below). That group, the `level` option and the address are gone: no song is ridden on the level.
- **The rotation counter on every ride.** ADR 29's counter (the whole turns the figure makes in one run of turning, shown from one, fading once it is still on a surface, never kept; as amended 2026-12-12) shows on every ride. One switch, `ROTATION_COUNTER` in `src/core/turnCount.ts`, turns it off everywhere.
- **The level ride is still the base.** The compiler still builds level rides, and the downhill ride is still made from one on load (ADR 29), so the course format, the built files and the tests of the level ride stay as they are.

## Consequences

- The product's ride changes for every song, including the first, teaching ride.
- The normal mode's rules (ADR 13, 14, 21, 26, 27) still describe the level ride, which is the base the downhill ride is made from; no player rides it as it is.
- The rotation counter makes numbers part of the ordinary ride: ADR 13's and ADR 16's "no numbers" no longer holds for the ride.
- Saved settings from before keep a stored intensity; it is ignored.

## Amendment, 2026-12-11: the level rides are removed

The three level rides were kept so the two rides could be compared side by side. Ridden on a phone, the comparison was settled for the downhill ride, and a second way to ride a song left two code paths, a debug address and a song-list group to keep for a ride no player would choose. The group, the `level` flag on a picked song and on the game's options, `?level=1` and the level-ride list in the library are removed. Every ride, the fixture ride and the debug frames included, goes through `toDownhill`. The compiler, the built files and `checkRide` still work on the level ride, which stays the base the downhill ride is made from.

## Amendment, 2026-12-12: the counter is a setting

The rotation counter is a setting, "Rotation counter", on by default. Turned off, the game screen draws no counter; the ride goes on counting, so turning it back on shows the counter at once, mid-ride, without making the game again. `ROTATION_COUNTER` in `src/core/turnCount.ts` stays as the switch that takes the counter out of every ride.
