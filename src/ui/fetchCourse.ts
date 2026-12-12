import { checkCourse } from '../core/course.ts';
import { isOwnId } from '../core/ownSongs.ts';
import { unpackRide } from '../core/packRide.ts';
import type { Intensity, RideCourse } from '../core/types.ts';
import { loadOwnRides, loadOwnSound } from '../store/ownSongs.ts';

/**
 * The ride to play: the built-in fixture ride when `id` is null, one of the player's own songs
 * from what the device kept, or one that `npm run courses` built, at `intensity`.
 */
export async function fetchCourse(id: string | null, intensity: Intensity): Promise<RideCourse> {
  if (id === null) {
    const { default: fixture } = await import('../core/__fixtures__/sunrise.ride.json');
    return fixture as unknown as RideCourse;
  }
  if (isOwnId(id)) {
    const own = (await loadOwnRides(id))?.rides.find((ride) => ride.intensity === intensity);
    if (own?.v !== 2 || checkCourse(own).length > 0) {
      throw new Error('That song is no longer on this device.');
    }
    return own;
  }
  let course: RideCourse | null = null;
  if (/^[\w-]+$/.test(id)) {
    try {
      const response = await fetch(`${import.meta.env.BASE_URL}tracks/${id}.${intensity}.json`);
      // A server with no such file may answer with the page itself: that is not a ride either.
      if (response.ok) course = unpackRide(await response.json()) as RideCourse;
    } catch {
      course = null;
    }
  }
  if (course?.v !== 2 || checkCourse(course).length > 0) {
    throw new Error(`There is no ride called "${id}" here. "npm run courses" builds the rides.`);
  }
  return course;
}

/**
 * Where a song's sound is fetched from: its file among the built songs, or, for one of the
 * player's own, an address made for the sound the device kept. Call `release` when the game is
 * done with it.
 */
export async function soundAddress(id: string): Promise<{ url: string; release: () => void }> {
  if (!isOwnId(id)) {
    return { url: `${import.meta.env.BASE_URL}tracks/${id}.m4a`, release: () => {} };
  }
  const sound = await loadOwnSound(id);
  if (!sound) throw new Error('That song is no longer on this device.');
  const url = URL.createObjectURL(sound);
  return { url, release: () => URL.revokeObjectURL(url) };
}
