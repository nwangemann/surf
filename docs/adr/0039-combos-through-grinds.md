# 39. Combos run through grinds

- Status: accepted
- Date: 2026-12-12
- Amends: [ADR 29](0029-downhill-extreme.md) and [ADR 30](0030-downhill-is-the-default.md) (the rotation counter: what ends a run, and a bonus for linking)

## Context

The rotation counter (ADR 29, 30) counts the whole turns of one run of turning and ends the run once the figure has been still for 0.3 s off the air. A grind is off the air and still, so it ended the run: spin into a rail, grind it, spin off it, and the counter showed two separate counts. For the player that is one trick: the grind does not land them, it carries the trick on. Linking spins through a grind is also the hardest and most rewarding thing the downhill ride asks for, and the counter gave it nothing.

## Decision

- **A grind does not end a run.** While the rider is grinding, on an upper rail (ADR 31) or on an edge or ledge (ADR 17, 32), the run stays open; the turns made after the grind add to the same count. A run still ends once the figure has been still for `stillSec` on the surface and not grinding.
- **A link is a grind between two spin segments.** A spin segment is the turning between grinds (or between the run's start and its first grind), counted once it reaches `linkFrom` whole turns. A grind counts as a link when a spin segment came before it in the run and another comes after it. Rail to rail with no spin between counts each grind, once a spin comes after them. Spin, grind, spin is the baseline: one link.
- **Links earn a bonus that grows.** The count shown is the run's whole turns plus `linkBonus` × (1 + 2 + … + links): +1 for one link, +3 for two, +6 for three. It stays small next to the turns themselves, and grows faster the longer the chain.
- **The counter celebrates links, louder the longer the chain.** The counter carries the chain's length, in three steps: one link warms its colour and shows the bonus beside the count; two make the count bigger and gold, with a pulse; three or more add a glow that runs through the colours and rings that burst out from it. Each new link pops afresh. Under less motion the colours change and nothing moves.
- **Still nothing is kept.** The count, the bonus and the chain fade with the run, as before (ADR 30): no total, no best, nothing stored.

## Consequences

- The counter is now a little more of a score: it rewards one way of riding above others. It stays one number that fades, can be turned off (ADR 30, amendment), and changes nothing in the ride itself.
- A grind that lasts long holds the count on screen through it, which shows the player that the trick is still going.
- `linkFrom`, `linkBonus` and the chain's three steps are in `TURN_COUNT` (`src/core/turnCount.ts`) and the counter's styles.

## As built

- `RideView.links` carries the shown run's links (`linksShown`); the view is published at once when it changes, as it is for a new whole turn.
- `.turns` carries `data-chain` (1, 2 or 3 for three or more) and a `.turns-bonus` tag with the bonus (`linkBonusOf`), keyed by the links so each new one pops in afresh. The tag sits on the side of the count towards the middle of the screen, and moves with the counter when left-handed.
- Step 1: the count turns amber and the tag shows. Step 2: the count grows to 4.4 rem and turns gold with a soft glow; the whole counter pulses on its own 0.9 s pace, not the song's. Step 3: the count grows to 5 rem, its colour and the tag's run through gold, pink, cyan and green every 1.4 s, and two rings burst out from behind it, half a cycle apart. Under less motion, step 3 is a still pink, without rings, and nothing pulses or pops.
