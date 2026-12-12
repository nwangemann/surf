/**
 * How far a ride has loaded, as one share from 0 to 1 for the loading screen. Loading goes
 * through these stages in order: the code (the page's own, then the renderer's), the song's
 * bytes, building the world (the surfaces and the scene), and decoding the sound. Each stage
 * reports its own fraction; the screen shows the whole.
 */
export const LOAD_STAGES = ['code', 'song', 'world', 'sound'] as const;
export type LoadStage = (typeof LOAD_STAGES)[number];

/**
 * Each stage's share of the line, roughly its share of the wait on a phone's network: the song is
 * most of the bytes. `index.html`'s boot screen fills the first half of `code` by itself.
 */
export const LOAD_SHARE: Readonly<Record<LoadStage, number>> = {
  code: 0.15,
  song: 0.65,
  world: 0.1,
  sound: 0.1,
};

/**
 * The whole share loaded at `stage`, that stage being `fraction` done. A fraction that is not
 * known (NaN, as for a song whose size the server does not say) counts as none of the stage.
 */
export function loadShare(stage: LoadStage, fraction: number): number {
  let before = 0;
  for (const each of LOAD_STAGES) {
    if (each === stage) break;
    before += LOAD_SHARE[each];
  }
  const done = Number.isFinite(fraction) ? Math.min(1, Math.max(0, fraction)) : 0;
  return Math.min(1, before + LOAD_SHARE[stage] * done);
}
