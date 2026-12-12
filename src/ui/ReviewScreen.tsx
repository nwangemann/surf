import { useEffect, useMemo, useRef, useState } from 'react';
import { createBeatCheck, type BeatCheck } from '../audio/beatCheck.ts';
import {
  corrected,
  CORRECTION,
  firstCorrections,
  isUnsure,
  nudged,
  type Corrections,
} from '../core/corrections.ts';
import { INTENSITY_NAMES, lengthLabel } from '../core/library.ts';
import { reviewStrip } from '../core/reviewStrip.ts';
import type { Intensity } from '../core/types.ts';
import { createCreator, type Creator } from '../worker/client.ts';
import { makeRides, type MadeSong } from '../worker/importSong.ts';
import { drawStrip, stripWidth } from './reviewCanvas.ts';
import { RidePreview } from './RidePreview.tsx';

const INTENSITIES: readonly Intensity[] = [0, 1, 2];
const TEMPI = [
  [0.5, 'Half'],
  [1, 'As heard'],
  [2, 'Double'],
] as const;
/** Milliseconds a correction waits for another before the rides are made again. */
const SETTLE_MS = 250;

interface ReviewScreenProps {
  /** The song that was made and is not yet kept. */
  readonly made: MadeSong;
  /** How wild the ride shown is; choosing another shows that ride. */
  readonly intensity: Intensity;
  readonly onIntensity: (intensity: Intensity) => void;
  /** Keeps the song as corrected; rejects with the plain reason when the device will not. */
  readonly onKeep: (made: MadeSong) => Promise<void>;
  readonly onDiscard: () => void;
  readonly still: boolean;
}

/**
 * The creator's review (ADR 11): the ride that was made of a player's song, before it is kept.
 * The autopilot rides its first fullest section, and under it the whole ride lies as a strip
 * seen from above, to be scrolled sideways. What the analysis heard wrong can be put right:
 * each correction makes the rides again from the analysis in hand, without a second listening.
 */
export function ReviewScreen({
  made,
  intensity,
  onIntensity,
  onKeep,
  onDiscard,
  still,
}: ReviewScreenProps) {
  const { entry } = made;
  const { analysis, seed } = made.rides;
  // The rides shown, and the corrections asked for: the rides follow a moment behind.
  const [rides, setRides] = useState(made.rides);
  const [corrections, setCorrections] = useState(
    () => made.rides.corrections ?? firstCorrections(analysis),
  );
  const [making, setMaking] = useState(false);
  const creator = useRef<Creator | null>(null);
  const wanted = useRef(0);
  const course = rides.rides[intensity];
  const problems = rides.problems[intensity] ?? [];
  const strip = useMemo(() => course && reviewStrip(course), [course]);
  // Where the autopilot rides from, and the beat is heard from: the first fullest section.
  const hearFrom = strip?.sections.find((section) => section.full === 1)?.t0 ?? 0;
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const placed = useRef(false);
  const [keeping, setKeeping] = useState(false);
  const [refusal, setRefusal] = useState('');

  useEffect(() => {
    const element = canvas.current;
    const box = scroller.current;
    const context = element?.getContext('2d');
    if (!element || !box || !context || !strip || !course) return;
    const draw = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const wide = stripWidth(strip.durationSec, scale, box.clientWidth);
      element.style.width = `${wide}px`;
      element.width = Math.round(wide * scale);
      element.height = Math.round(box.clientHeight * scale);
      drawStrip(context, element.width, element.height, scale, strip, course.hue);
      return wide;
    };
    // It opens on the part the autopilot is riding, the first fullest section a little in, and
    // stays where the player has moved it when the ride is made again.
    const wide = draw();
    if (!placed.current) {
      placed.current = true;
      box.scrollLeft = (hearFrom / strip.durationSec) * wide - box.clientWidth * 0.15;
    }
    const observer = new ResizeObserver(draw);
    observer.observe(box);
    return () => observer.disconnect();
  }, [strip, course, hearFrom]);

  useEffect(
    () => () => {
      wanted.current = -1;
      creator.current?.dispose();
      creator.current = null;
    },
    [],
  );

  const correct = (next: Corrections) => {
    setCorrections(next);
    setMaking(true);
    setRefusal('');
    const mine = ++wanted.current;
    // Presses come in runs: the rides are made for the last of them.
    setTimeout(() => {
      if (wanted.current !== mine) return;
      creator.current ??= createCreator();
      makeRides(creator.current, entry, { analysis, seed, corrections: next }).then(
        (remade) => {
          if (wanted.current !== mine) return;
          setRides(remade);
          setMaking(false);
        },
        () => {
          if (wanted.current !== mine) return;
          setMaking(false);
          setRefusal('The ride could not be made again. The one shown is the last that was.');
        },
      );
    }, SETTLE_MS);
  };
  const unsure = isUnsure(analysis);
  // The beat as corrected: what the click sounds on at once, before the rides have followed.
  const grid = useMemo(() => corrected(analysis, corrections), [analysis, corrections]);
  const tempo = grid.tempo;
  const beat = useRef<BeatCheck | null>(null);
  const hearButton = useRef<HTMLButtonElement>(null);
  const [hearing, setHearing] = useState(false);
  useEffect(() => {
    beat.current?.setBeats(grid.beats, grid.downbeats);
  }, [grid]);
  useEffect(() => () => beat.current?.dispose(), []);
  const hear = () => {
    if (hearing) {
      beat.current?.stop();
      setHearing(false);
      return;
    }
    beat.current ??= createBeatCheck(
      made.file,
      (count) => hearButton.current?.setAttribute('data-clicks', String(count)),
      () => setHearing(false),
    );
    beat.current.setBeats(grid.beats, grid.downbeats);
    setHearing(true);
    void beat.current.start(hearFrom);
  };

  const keep = () => {
    setKeeping(true);
    setRefusal('');
    onKeep({ ...made, rides }).catch((error: unknown) => {
      setKeeping(false);
      setRefusal(
        error instanceof Error && error.name === 'Refused'
          ? error.message
          : 'The song could not be kept. Something went wrong.',
      );
    });
  };

  return (
    <div className="review" aria-busy={making}>
      {course && <RidePreview id={entry.id} intensity={intensity} still={still} course={course} />}
      <div className="review-sheet">
        <div className="review-body">
          <div className="review-about">
            <h2>{entry.title}</h2>
            <p>
              {lengthLabel(entry.durationSec)} · {Math.round(tempo)} beats a minute
            </p>
          </div>
          <div
            ref={scroller}
            className="review-strip"
            role="img"
            aria-label="The whole ride seen from above: each instrument’s ribbon along the song"
            tabIndex={0}
          >
            <canvas ref={canvas} />
          </div>
          <fieldset className="menu-intensity">
            <legend>How wild</legend>
            {INTENSITIES.map((value) => (
              <label key={value}>
                <input
                  type="radio"
                  name="review-intensity"
                  checked={intensity === value}
                  onChange={() => onIntensity(value)}
                />
                <span>{INTENSITY_NAMES[value]}</span>
              </label>
            ))}
          </fieldset>
          {problems.length > 0 && (
            <div className="review-problems" role="note">
              <p>This ride may be rough in places. The check of it found:</p>
              <ul>
                {problems.slice(0, 3).map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
                {problems.length > 3 && <li>and {problems.length - 3} more</li>}
              </ul>
            </div>
          )}
          {unsure && (
            <p className="review-unsure" role="note">
              No steady beat was found in this song
              {corrections.freeFlow ? ', so the ride is laid out on an even count.' : '.'}
            </p>
          )}
          <details className="review-fix">
            <summary>Put the beat right</summary>
            <div className="review-fix-body">
              {unsure && (
                <label className="review-free">
                  <input
                    type="checkbox"
                    checked={corrections.freeFlow}
                    onChange={(event) =>
                      correct({ ...corrections, freeFlow: event.currentTarget.checked })
                    }
                  />
                  <span>Free-flow: an even count, not the beat that was heard</span>
                </label>
              )}
              <fieldset className="menu-intensity" disabled={corrections.freeFlow}>
                <legend>Tempo</legend>
                {TEMPI.map(([value, name]) => (
                  <label key={value}>
                    <input
                      type="radio"
                      name="review-tempo"
                      checked={corrections.tempo === value}
                      onChange={() => correct({ ...corrections, tempo: value })}
                    />
                    <span>
                      {name}
                      <small>{Math.round(analysis.tempo * value)}</small>
                    </span>
                  </label>
                ))}
              </fieldset>
              <div className="review-nudge" role="group" aria-label="Move the beat">
                <button
                  type="button"
                  disabled={
                    corrections.freeFlow || corrections.beatShiftMs <= -CORRECTION.maxShiftMs
                  }
                  onClick={() => correct(nudged(corrections, -1))}
                >
                  Earlier
                </button>
                <output aria-label="The beat is moved by">
                  {corrections.beatShiftMs > 0 ? '+' : ''}
                  {corrections.beatShiftMs} ms
                </output>
                <button
                  type="button"
                  disabled={
                    corrections.freeFlow || corrections.beatShiftMs >= CORRECTION.maxShiftMs
                  }
                  onClick={() => correct(nudged(corrections, 1))}
                >
                  Later
                </button>
              </div>
              <button
                ref={hearButton}
                type="button"
                className="review-hear"
                aria-pressed={hearing}
                onClick={hear}
              >
                {hearing ? 'Stop the click' : 'Hear the beat, as a click on the song'}
              </button>
              <button
                type="button"
                className="review-remix"
                onClick={() => correct({ ...corrections, remix: corrections.remix + 1 })}
              >
                Remix: lay it out another way
              </button>
            </div>
          </details>
        </div>
        {refusal && <p role="alert">{refusal}</p>}
        <div className="review-choice">
          <button type="button" onClick={onDiscard} disabled={keeping}>
            Discard
          </button>
          <button type="button" className="review-keep" onClick={keep} disabled={keeping || making}>
            Keep it
          </button>
        </div>
      </div>
    </div>
  );
}
