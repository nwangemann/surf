# 5. Data contracts: analysis, course, runtime

- Status: accepted; amended by [ADR 14](0014-terrain-from-music.md): course version 2 carries a ribbon for each layer and each layer's onsets, and has no events or par
- Date: 2026-12-09

## Context

Library songs are prepared at build time and user songs on the device. Both must produce the same thing, and many small pieces of work must be able to proceed against fixed shapes.

## Decision

Three layers, each a pure function of the one before. All in `src/core/types.ts`, versioned.

```
audio ──analyze──▶ Analysis ──compile(seed, difficulty)──▶ Course ──▶ runtime
                                   ▲                          │
                              pattern library            validate (bot)
```

```ts
interface Analysis {
  // music facts only; nothing about gameplay
  v: 1;
  durationSec: number;
  sampleRate: number;
  beats: number[]; // seconds
  downbeats: number[]; // indices into beats
  beatsPerBar: number;
  tempo: number;
  beatConfidence: number;
  sections: { t0: number; t1: number; label: string }[]; // same label = same material
  energy: Uint8Array; // 30 Hz, whole mix
  layers: Layer[]; // one per instrument role present in the song (ADR 0012)
  layerSource: 'stems' | 'spectral';
}

type Role = 'drums' | 'bass' | 'vocals' | 'guitar' | 'keys' | 'synth';
interface Layer {
  role: Role;
  env: Uint8Array; // 30 Hz loudness of this layer alone
  onsets: { t: number; strength: number }[];
  active: [number, number][]; // spans where the layer is playing
  share: number; // its part of the song's total energy, 0..1
}

interface Course {
  v: 1;
  id: string;
  title: string;
  artist: string;
  seed: number;
  difficulty: 0 | 1 | 2;
  beats: number[];
  bars: number[];
  jumpBeats: number; // beats a pop on the flat lasts; not a whole number (ADR 24)
  sections: { t0: number; t1: number; label: string; tier: 0 | 1 | 2 | 3; palette: string }[];
  dist: number[]; // S(t) sampled at 10 Hz, metres
  spine: number[]; // every 4 m: [yaw, pitch] deltas; integrated to positions at load
  hue: number; // song base hue, from its key (ADR 0012)
  energy: string; // base64 of Analysis.energy
  layers: { role: Role; env: string; active: [number, number][]; share: number }[];
  events: CourseEvent[]; // sorted by t
  par: number; // bot's best score; stars are shares of it
}

interface CourseEvent {
  t: number;
  k: EventKind;
  lane: -1 | 0 | 1;
  dur?: number;
  role?: Role;
}
type EventKind = 'drop' | 'ramp' | 'ring' | 'rail' | 'rock' | 'wall';
```

- `drop`: droplet pickup. `ramp`: launch pad, two-beat air. `ring`: gate in the air, reached by a jump. `rail`: a contact surface to grind for `dur`. `rock`: jump it or dodge it. `wall`: blocks a lane, dodge only.
- Later kinds, not in v1: `gap`, `barrel` (dive under), `boost`, `fork` (branching wave).
- **Audio reactivity uses the baked layer envelopes, not a live analyser.** It is deterministic, costs nothing at run time, and lets visuals anticipate a hit (swell before the drop).
- A library song is `tracks/<id>.m4a` plus `tracks/<id>.<difficulty>.json`. A user song (phase 2) is the same shape in IndexedDB and OPFS. The runtime does not know the difference.

## As built

The shapes live in `src/core/types.ts` and `src/core/layers.ts`, which are the reference; the sketch above is the outline. Differences from the sketch: `Analysis` also carries the song's `key` (the palette needs it) and drops `sampleRate`; a `Course` carries `durationSec`; sections carry no palette name, because a song has one palette (ADR 12) and a section changes only its light.

## Consequences

The runtime cannot tell a library song from an imported one. A change to either shape raises its version number.
