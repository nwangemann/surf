import { frameEnergy, layersFromStems } from '../analysis/layers.ts';
import type { Analysis } from '../core/types.ts';
import type { RenderedSong } from './song.ts';

/**
 * The game's `Analysis` of a synthetic song, from its exact answers and its true stems: what a
 * perfect analyser would report. The course generator is developed and tested against this, so
 * its tests do not depend on how well the real analyser hears.
 */
export function analysisOfSong(rendered: RenderedSong): Analysis {
  const { truth, sampleRate } = rendered;
  const mix = frameEnergy({ samples: rendered.mix, sampleRate });
  const loud = Math.sqrt(Math.max(...mix));
  const key = truth.keys[0];
  return {
    v: 1,
    durationSec: truth.duration,
    beats: truth.beats,
    downbeats: truth.downbeats.map((_, i) => i * truth.beatsPerBar),
    beatsPerBar: truth.beatsPerBar,
    tempo: truth.bpm,
    beatConfidence: 1,
    key: key ? { tonic: key.tonic, minor: key.mode === 'minor' } : null,
    sections: (truth.sections ?? []).map((s) => ({ t0: s.start, t1: s.end, label: s.label })),
    energy: Uint8Array.from(mix, (e) => Math.round((255 * Math.sqrt(e)) / loud)),
    layers: layersFromStems(
      rendered.roles.map((role) => ({ role, samples: rendered.stems[role], sampleRate })),
    ),
    layerSource: 'stems',
  };
}
