import { useEffect, useState, useSyncExternalStore } from 'react';
import { fetchSound } from '../audio/engine.ts';
import { loadShare } from '../core/loading.ts';
import { isRiderBoard, isRiderColour } from '../core/riderLook.ts';
import { DEFAULT_SETTINGS, lessMotion, type Settings } from '../core/settings.ts';
import { linkBonusOf } from '../core/turnCount.ts';
import type { Intensity } from '../core/types.ts';
import type { RideGame, RideView } from '../game/rideGame.ts';
import { attachRideInput } from '../input/rideTouch.ts';
import { deviceHaptics } from '../native/shell.ts';
import { fetchCourse, soundAddress } from './fetchCourse.ts';
import { LoadingScreen } from './LoadingScreen.tsx';
import { TuningPanel } from './TuningPanel.tsx';
import { useFreshCanvas } from './useFreshCanvas.ts';

const EMPTY: RideView = {
  phase: 'ready',
  across: 0,
  airborne: false,
  grinding: false,
  progress: 0,
  problem: '',
  hint: null,
  taught: false,
  rotation: 'free',
  terrain: 'enhanced',
  turns: 0,
  turnsLanded: false,
  links: 0,
};

/** What each of the first ride's marks shows, for those who cannot see it. */
const HINTS = {
  carve: 'Drag sideways to carve',
  pop: 'Tap to pop',
  spin: 'In the air, drag sideways to spin',
} as const;
const noGame = () => () => {};

/** Lets the screen draw before a long piece of work: a frame, or a moment where frames are held. */
const breathe = () =>
  new Promise<void>((done) => {
    requestAnimationFrame(() => done());
    setTimeout(done, 50);
  });

/** To the hundredth, so a share that has not moved on screen does not draw again. */
const hundredths = (share: number) => Math.round(share * 100) / 100;

/** A ride picked from the song list: `id` null is the built-in ride. */
export interface Picked {
  readonly id: string | null;
  readonly intensity: Intensity;
}

interface GameScreenProps {
  /** The ride to play. Without it the page's address says: `?course=<id>&intensity=<0|1|2>`. */
  readonly picked?: Picked;
  /** Goes back to the song list, where there is one to go back to. */
  readonly onLeave?: () => void;
  /** The player's settings. Without them (a ride opened by its address) the device's own hold. */
  readonly settings?: Settings;
  /**
   * The player's first ride: moving marks show the thumb what to do until it has been done.
   * `onTaught` is called once that is so, or the song has ended.
   */
  readonly teach?: boolean;
  readonly onTaught?: () => void;
}

/** The game: the canvas the loop draws into, and the little that is shown over it. */
export function GameScreen({ picked, onLeave, settings, teach, onTaught }: GameScreenProps) {
  const { ref, generation, claim } = useFreshCanvas();
  const [game, setGame] = useState<RideGame | null>(null);
  const [failure, setFailure] = useState('');
  // How far loading has come (`src/core/loading.ts`): the page's own code is in.
  const [loaded, setLoaded] = useState(() => loadShare('code', 0.5));
  const [title, setTitle] = useState<string>();
  const [query] = useState(() => new URLSearchParams(window.location.search));
  // The game is made again only when one of these changes, not when any setting does.
  const less = settings
    ? lessMotion(settings, window.matchMedia('(prefers-reduced-motion: reduce)').matches)
    : undefined;
  const latencyMs = settings?.latencyMs;
  const rotation = settings?.rotation ?? DEFAULT_SETTINGS.rotation;
  // `?terrain=calm` rides Calm (ADR 38) for a ride opened by its address.
  const terrain = settings?.terrain ?? (query.get('terrain') === 'calm' ? 'calm' : 'enhanced');
  const counter = settings?.rotationCounter ?? DEFAULT_SETTINGS.rotationCounter;
  // `?rider=<colour>` dresses the rider, and `?board=<board>` gives them a board, for a ride
  // opened by its address (ADR 13).
  const dressed = query.get('rider');
  const riderColour = settings?.riderColour ?? (isRiderColour(dressed) ? dressed : 'paper');
  const boarded = query.get('board');
  const riderBoard = settings?.riderBoard ?? (isRiderBoard(boarded) ? boarded : 'quaver');
  // `?helmet=0` rides bare-headed (ADR 35) for a ride opened by its address.
  const helmet = settings?.helmet ?? query.get('helmet') !== '0';

  useEffect(() => {
    const element = claim();
    if (!element) return;
    let made: RideGame | null = null;
    let detach = () => {};
    let release = () => {};
    let gone = false;
    // The renderer's code and the song's bytes come at once, and the code from the start; the
    // line shows the song once the code is in. A frozen frame has no sound to fetch.
    let codeIn = false;
    let fetched = Number.NaN;
    const showSong = () => {
      if (codeIn) setLoaded(hundredths(loadShare('song', fetched)));
    };
    const code = import('../game/rideGame.ts').then((chunk) => {
      codeIn = true;
      showSong();
      return chunk;
    });
    void (async () => {
      try {
        // A ride by its address is made from intensity 2 unless another is asked for (ADR 30).
        const asked = query.get('intensity');
        const intensity = asked === '0' ? 0 : asked === '1' ? 1 : 2;
        const course = picked
          ? await fetchCourse(picked.id, picked.intensity)
          : await fetchCourse(query.get('course'), intensity);
        if (gone) return;
        if (picked) setTitle(course.title);
        const sound = await soundAddress(course.id);
        release = sound.release;
        if (gone) return release();
        const [{ createRideGame }, bytes] = await Promise.all([
          code,
          query.has('freeze')
            ? null
            : fetchSound(sound.url, (fraction) => {
                fetched = fraction;
                showSong();
              }),
        ]);
        if (gone) return;
        setLoaded(loadShare('world', 0));
        await breathe();
        if (gone) return;
        // `?quality=off` holds full resolution; `?scale=0.7` holds that scale.
        const pinned = Number(query.get('scale'));
        const scale = query.get('quality') === 'off' ? 1 : pinned > 0 ? pinned : undefined;
        // `?taper=1` tries tapered ribbon edges (ADR 34) at 0.4 of the half-width; `?taper=<share>`.
        const tapered = query.get('taper');
        const taperShare = tapered === '1' ? 0.4 : Number(tapered);
        const edgeTaper = taperShare > 0 ? Math.min(0.9, taperShare) : undefined;
        made = createRideGame(element, course, {
          startAt: Number(query.get('t') ?? 0) || 0,
          freeze: query.has('freeze'),
          bot: query.get('bot') === '1',
          ...(scale === undefined ? {} : { scale }),
          trackUrl: sound.url,
          ...(less === undefined ? {} : { lessMotion: less }),
          ...(latencyMs === undefined ? {} : { latencyMs }),
          teach: teach === true,
          rotation,
          terrain,
          ...(edgeTaper === undefined ? {} : { edgeTaper }),
          riderColour,
          riderBoard,
          helmet,
          haptics: deviceHaptics(),
          // `?theme=<id>` dresses the ride in another theme (ADR 23).
          ...(query.has('theme') ? { theme: query.get('theme') ?? '' } : {}),
        });
        detach = attachRideInput(element, made);
        if (bytes) {
          setLoaded(loadShare('sound', 0));
          await made.prepare(bytes);
          if (gone) return;
        }
        setGame(made);
      } catch (error) {
        setFailure(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      gone = true;
      detach();
      made?.dispose();
      release();
    };
  }, [
    query,
    picked,
    less,
    latencyMs,
    teach,
    rotation,
    terrain,
    riderColour,
    riderBoard,
    helmet,
    claim,
  ]);

  const view = useSyncExternalStore(game?.subscribe ?? noGame, () => game?.view() ?? EMPTY);
  const problem = failure || view.problem;
  const done = view.taught || view.phase === 'ended';
  useEffect(() => {
    if (teach && done) onTaught?.();
  }, [teach, done, onTaught]);
  const leave = onLeave && (
    <button type="button" className="quiet" onClick={onLeave}>
      Pick another
    </button>
  );

  return (
    <main
      className="game"
      data-phase={game ? view.phase : 'booting'}
      data-across={view.across}
      data-airborne={view.airborne}
      data-grinding={view.grinding}
      data-hand={settings?.leftHanded ? 'left' : 'right'}
      data-motion={less ? 'less' : undefined}
      data-taught={teach ? view.taught : undefined}
      data-rotation={game ? view.rotation : undefined}
      data-terrain={game ? view.terrain : undefined}
      data-counter={counter ? 'on' : 'off'}
    >
      <canvas key={generation} ref={ref} className="game-canvas" />
      {!game && !problem && (
        <div className="game-loading">
          <LoadingScreen share={loaded} {...(title === undefined ? {} : { title })} />
        </div>
      )}
      {(view.phase === 'playing' || view.phase === 'paused' || view.phase === 'frozen') && (
        <div className="hud">
          <div className="hud-row">
            {view.phase === 'playing' && (
              <button
                type="button"
                className="hud-pause"
                aria-label="Pause"
                onClick={() => game?.pause()}
              />
            )}
          </div>
          <div
            className="meter meter-thin"
            role="progressbar"
            aria-label="Song"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(view.progress * 100)}
          >
            <div className="meter-fill" style={{ width: `${view.progress * 100}%` }} />
            {game?.sections.map((share) => (
              <div key={share} className="meter-mark" style={{ left: `${share * 100}%` }} />
            ))}
          </div>
        </div>
      )}
      {counter && view.turns > 0 && (
        // The downhill ride's rotation counter (ADR 29, 30): each new whole turn pops in afresh.
        // The setting hides it; the ride goes on counting, so turning it on needs no new game.
        // A chain of spins linked through grinds (ADR 39) warms it, in three steps, and shows the
        // bonus beside it, popping afresh with each new link.
        <div
          className="turns"
          data-landed={view.turnsLanded}
          data-chain={view.links > 0 ? Math.min(view.links, 3) : undefined}
          aria-hidden="true"
        >
          <span key={view.turns} className="turns-count">
            {view.turns}
          </span>
          {view.links > 0 && (
            <span key={`link-${view.links}`} className="turns-bonus">
              +{linkBonusOf(view.links)}
            </span>
          )}
        </div>
      )}
      {view.hint && (
        <div className="hint" data-hint={view.hint} role="img" aria-label={HINTS[view.hint]} />
      )}
      {game && (view.phase === 'ready' || view.phase === 'loading') && !problem && (
        <div className="overlay">
          <h1>{picked && game ? game.title : 'Surf a Song'}</h1>
          <button
            type="button"
            disabled={!game || view.phase === 'loading'}
            onClick={() => void game?.start()}
          >
            {view.phase === 'loading' ? 'Loading…' : 'Tap to start'}
          </button>
          {leave}
        </div>
      )}
      {view.phase === 'paused' && (
        <div className="overlay">
          <h2>Paused</h2>
          <button type="button" onClick={() => game?.resume()}>
            Resume
          </button>
          <button type="button" className="quiet" onClick={() => game?.again()}>
            Start over
          </button>
          {leave}
        </div>
      )}
      {view.phase === 'ended' && (
        <div className="overlay">
          <p className="overlay-note">The song is over</p>
          <h2>{game?.title}</h2>
          <button type="button" onClick={() => game?.again()}>
            Ride again
          </button>
          {leave}
        </div>
      )}
      {problem && (
        <div className="overlay">
          <p role="alert">{problem}</p>
          {leave}
        </div>
      )}
      {game && query.has('tune') && <TuningPanel game={game} />}
    </main>
  );
}
