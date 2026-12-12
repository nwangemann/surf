import { useEffect, useState } from 'react';
import type { RideGame } from '../game/rideGame.ts';
import { fetchCourse } from './fetchCourse.ts';
import { useFreshCanvas } from './useFreshCanvas.ts';
import type { RideCourse } from '../core/types.ts';
import type { Picked } from './GameScreen.tsx';

/**
 * The autopilot riding a song with no sound, for behind the song list: it begins at the song's
 * fullest section. With `still` (a player who asked for less motion) it is one frame of it. If the ride
 * cannot be had, nothing is drawn: the list does not need it. Given a `course` (a ride not yet
 * kept, for the creator's review) it rides that one and fetches nothing.
 */
export function RidePreview({
  id,
  intensity,
  still,
  course: given,
  maxScale,
}: Picked & {
  readonly still: boolean;
  readonly course?: RideCourse;
  /** The largest scene scale: a picture behind a list need not be sharp (default 1). */
  readonly maxScale?: number;
}) {
  const { ref, generation, claim } = useFreshCanvas();
  const [state, setState] = useState('loading');

  useEffect(() => {
    const element = claim();
    if (!element) return;
    let made: RideGame | null = null;
    let gone = false;
    void (async () => {
      try {
        // The renderer is its own chunk, so the list can be on screen before it has come.
        const [{ createRideGame }, course] = await Promise.all([
          import('../game/rideGame.ts'),
          given ?? fetchCourse(id, intensity),
        ]);
        if (gone) return;
        const top = Math.max(...course.sections.map((section) => section.tier));
        made = createRideGame(element, course, {
          startAt: course.sections.find((section) => section.tier === top)?.t0 ?? 0,
          bot: true,
          // Calm behind the list's words (ADR 38).
          terrain: 'calm',
          trackUrl: '',
          lessMotion: still,
          ...(maxScale === undefined ? {} : { maxScale }),
          ...(still ? { freeze: true } : { preview: true }),
        });
        setState(still ? 'still' : 'riding');
      } catch {
        setState('none');
      }
    })();
    return () => {
      gone = true;
      made?.dispose();
    };
  }, [id, intensity, still, given, maxScale, claim]);

  return (
    <canvas
      key={generation}
      ref={ref}
      className="menu-preview"
      data-preview={state}
      aria-hidden="true"
    />
  );
}
