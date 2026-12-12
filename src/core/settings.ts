/**
 * What the player has set, and what the app remembers between visits. It is kept on the device
 * (`src/store/settings.ts`) and read back as untrusted data: anything that does not fit is
 * replaced by its default.
 */
import type { Terrain } from './downhill.ts';
import type { RideRotation } from './ride.ts';
import { isRiderBoard, isRiderColour, type RiderBoard, type RiderColour } from './riderLook.ts';

export interface Settings {
  /**
   * Less motion: no travelling ripples, a stiller paint pass, a still picture behind the song
   * list. `device` follows the device's own setting.
   */
  readonly motion: 'device' | 'less' | 'full';
  /** The pause button on the left, for a thumb on that side. */
  readonly leftHanded: boolean;
  /**
   * How many milliseconds later than the device reports the player hears the music: positive with
   * slow headphones. Between −300 and 500.
   */
  readonly latencyMs: number;
  /** The song last picked. (A stored `intensity` from before ADR 30 is ignored.) */
  readonly lastSong: string | null;
  /** Whether the player's first ride, which shows the thumb what to do, has been had. */
  readonly taught: boolean;
  /**
   * How the air turns the rider (ADR 20): `free`, a flick and drags set a rate of turn and the
   * rider is settled before landing; `tricks`, set half turns and flips.
   */
  readonly rotation: RideRotation;
  /**
   * What there is to ride (ADR 32, 38): `enhanced`, the default, a ledge under each upper rail and
   * bigger air; `calm`, the downhill ride alone. A stored `normal`, the old default, is Enhanced.
   */
  readonly terrain: Terrain;
  /** Whether the rotation counter shows the whole turns of each run of turning (ADR 30). */
  readonly rotationCounter: boolean;
  /** What the rider wears (ADR 13, the rider's colours). */
  readonly riderColour: RiderColour;
  /** The board the rider stands on (ADR 13, the boards). */
  readonly riderBoard: RiderBoard;
  /** Whether the rider wears the theme's helmet (ADR 35). */
  readonly helmet: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  motion: 'device',
  leftHanded: false,
  latencyMs: 0,
  lastSong: null,
  taught: false,
  rotation: 'free',
  terrain: 'enhanced',
  rotationCounter: true,
  riderColour: 'paper',
  riderBoard: 'quaver',
  helmet: true,
};

export const LATENCY_RANGE = { min: -300, max: 500 } as const;

/** The settings in `value`, each one that is missing or wrong replaced by its default. */
export function readSettings(value: unknown): Settings {
  if (typeof value !== 'object' || value === null) return DEFAULT_SETTINGS;
  const {
    motion,
    leftHanded,
    latencyMs,
    lastSong,
    taught,
    rotation,
    terrain,
    rotationCounter,
    riderColour,
    riderBoard,
    helmet,
  } = value as Record<string, unknown>;
  return {
    motion: motion === 'less' || motion === 'full' ? motion : 'device',
    leftHanded: leftHanded === true,
    latencyMs:
      typeof latencyMs === 'number' && Number.isFinite(latencyMs)
        ? Math.round(Math.min(LATENCY_RANGE.max, Math.max(LATENCY_RANGE.min, latencyMs)))
        : 0,
    lastSong: typeof lastSong === 'string' && /^[\w-]+$/.test(lastSong) ? lastSong : null,
    taught: taught === true,
    rotation: rotation === 'tricks' ? 'tricks' : 'free',
    terrain: terrain === 'calm' ? 'calm' : 'enhanced',
    rotationCounter: rotationCounter !== false,
    riderColour: isRiderColour(riderColour) ? riderColour : 'paper',
    riderBoard: isRiderBoard(riderBoard) ? riderBoard : 'quaver',
    helmet: helmet !== false,
  };
}

/** Whether the player gets less motion, given what the device itself asks for. */
export function lessMotion(settings: Settings, deviceAsks: boolean): boolean {
  return settings.motion === 'less' || (settings.motion === 'device' && deviceAsks);
}
