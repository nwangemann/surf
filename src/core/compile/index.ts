/**
 * `compile(analysis, options) → RideCourse` (ADR 14): the generator. It places nothing: it gives
 * the song its path and turns each instrument layer into a ribbon, from that layer's own playing
 * spans, loudness and notes. Pure and seeded; the same code makes the library's rides at build
 * time and, on the device, the rides of a player's own song.
 */
import { bytesToBase64 } from '../course.ts';
import type { Layer } from '../layers.ts';
import { hueForKey } from '../palette.ts';
import { themeOf } from '../theme.ts';
import { RIDE, type RideTuning } from '../rideTuning.ts';
import { jumpBeatsFor, TUNING, type Tuning } from '../tuning.ts';
import type { Analysis, Intensity, RideCourse, RideLayer } from '../types.ts';
import { shiftBeats, type Overrides } from './overrides.ts';
import { liftsOf } from './lifts.ts';
import { layoutRibbons } from './ribbons.ts';
import { distanceOf, dropLeapsOf, intensityOf, phrasesOf, sectionsOf, spineOf } from './shape.ts';

export interface CompileOptions {
  readonly id: string;
  readonly title: string;
  readonly artist: string;
  readonly seed: number;
  /** How wild the ride is: forward speed, and how tall the shapes stand. */
  readonly intensity: Intensity;
  /** The numbers the path is built with, and the ribbons' layout; the defaults unless given. */
  readonly tuning?: Tuning;
  readonly ride?: RideTuning;
  /** What a person has changed about this song's rides (the overrides file). */
  readonly overrides?: Overrides;
  /** The look of the ride's world (ADR 23); absent: the open sea. */
  readonly theme?: string;
}

const round = (v: number, places: number) => Number(v.toFixed(places));

/**
 * A layer as a ride carries it: its loudness, its playing spans, its share and its notes, each
 * note a time and a strength. A note too soft to round above nothing is left out: it would be a
 * crest of no height. With `notes` false the layer carries none, and its ribbon is shaped by its
 * loudness alone.
 */
export function rideLayerOf(layer: Layer, notes = true): RideLayer {
  return {
    role: layer.role,
    env: bytesToBase64(layer.env),
    active: layer.active.map(([a, b]) => [round(a, 2), round(b, 2)] as const),
    share: round(layer.share, 4),
    onsets: (notes ? layer.onsets : [])
      .toSorted((a, b) => a.t - b.t)
      .flatMap((onset) => {
        const strength = round(Math.min(1, Math.max(0, onset.strength)), 2);
        return strength > 0 ? [round(onset.t, 3), strength] : [];
      }),
  };
}

/** The length of a bar in seconds: the middle one of the song's own bars, else from its tempo. */
function barSecondsOf(analysis: Analysis): number {
  const starts = analysis.downbeats.map((beat) => analysis.beats[beat] ?? 0);
  const lengths = starts
    .slice(1)
    .map((t, i) => t - (starts[i] ?? 0))
    .filter((length) => length > 0)
    .toSorted((a, b) => a - b);
  const middle = lengths[Math.floor(lengths.length / 2)];
  if (middle !== undefined) return middle;
  return (analysis.tempo > 0 ? 60 / analysis.tempo : 0.5) * Math.max(1, analysis.beatsPerBar);
}

/**
 * Makes a ride from a song's analysis: the mix gives the path (speed, turns, climbs and drops),
 * and each layer gives one ribbon. Layers heard in the mix's spectrum, not from stems, have note
 * times that can be trusted for the drums only (ADR 12), so there the other ribbons carry no
 * notes and come out smoother.
 */
export function compile(input: Analysis, options: CompileOptions): RideCourse {
  const tuning = options.tuning ?? TUNING;
  const overrides = options.overrides ?? {};
  const seed = overrides.seed ?? options.seed;
  const analysis = shiftBeats(input, overrides.beatShift ?? 0);

  const intensity = intensityOf(analysis);
  const sections = sectionsOf(analysis, intensity);
  const phrases = phrasesOf(analysis, sections);
  const dropLeaps = dropLeapsOf(sections, intensity);
  const drops = dropLeaps.map(({ t }) => t);
  const dist = distanceOf(analysis.durationSec, intensity, options.intensity, tuning);
  const spine = spineOf(analysis.durationSec, dist, intensity, phrases, drops, seed);
  const beat = analysis.tempo > 0 ? 60 / analysis.tempo : 0.5;
  const heard = analysis.layerSource === 'stems';
  const ride = options.ride ?? RIDE;
  const barSec = barSecondsOf(analysis);
  const layers = analysis.layers.map((layer) =>
    rideLayerOf(layer, heard || layer.role === 'drums'),
  );
  const ribbons = layoutRibbons(layers, dist, barSec, ride, seed);

  return {
    v: 2,
    id: options.id,
    title: options.title,
    artist: options.artist,
    durationSec: round(analysis.durationSec, 3),
    seed,
    intensity: options.intensity,
    beats: analysis.beats.map((t) => round(t, 3)),
    bars: [...analysis.downbeats],
    jumpBeats: jumpBeatsFor(beat),
    sections,
    dist,
    spine,
    hue: themeOf(options.theme).hue ?? hueForKey(analysis.key),
    ...(options.theme === undefined ? {} : { theme: options.theme }),
    ...(analysis.key ? { tonic: analysis.key.tonic, minor: analysis.key.minor } : {}),
    energy: bytesToBase64(analysis.energy),
    layers,
    ribbons,
    lifts: liftsOf(
      {
        sections,
        drops: dropLeaps,
        phrases,
        dist,
        layers,
        ribbons,
        bars: analysis.downbeats.map((i) => analysis.beats[i] ?? 0),
        barSec,
        durationSec: analysis.durationSec,
        intensity: options.intensity,
      },
      ride,
    ),
  };
}
