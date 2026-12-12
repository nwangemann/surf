import { useCallback, useEffect, useRef, useState } from 'react';
import {
  DOWNHILL_INTENSITY,
  intensityFor,
  lengthLabel,
  songList,
  type SongEntry,
} from '../core/library.ts';
import { NOT_SOUND, titleOf } from '../core/ownSongs.ts';
import { reportPace, startPace, type Pace } from '../core/painting.ts';
import { lessMotion, type Settings } from '../core/settings.ts';
import type { Intensity } from '../core/types.ts';
import type { Picked } from './GameScreen.tsx';
import { soundFileTypes } from '../native/shell.ts';
import { deleteOwnSong, listOwnSongs } from '../store/ownSongs.ts';
import { Cancelled, type Job } from '../worker/client.ts';
import { keepSong, makeSong, type MadeSong } from '../worker/importSong.ts';
import { PaintingWave } from './PaintingWave.tsx';
import { ReviewScreen } from './ReviewScreen.tsx';
import { RidePreview } from './RidePreview.tsx';
import { SettingsDialog } from './SettingsDialog.tsx';

/** A song of the list as picked: ridden downhill, from its wildest built ride (ADR 30). */
const pickedOf = (song: SongEntry): Picked => ({
  id: song.builtIn ? null : song.id,
  intensity: intensityFor(song, DOWNHILL_INTENSITY),
});

interface SongSelectProps {
  /** They hold the song last picked (to mark it). */
  readonly settings: Settings;
  readonly onChange: (change: Partial<Settings>) => void;
  readonly onPick: (picked: Picked, song: SongEntry) => void;
  /**
   * A recording another app handed over (the native shell): the list opens already adding it,
   * as if it had been picked here. Its file is null when it could not be read, and the list
   * then opens saying so. Read once, when the list is made: give the list a new `key` for each.
   */
  readonly opened?: { readonly file: File | null } | null;
}

/** The song list: every song, ridden downhill (ADR 30). */
export function SongSelect({ settings, onChange, onPick, opened }: SongSelectProps) {
  const { lastSong: last } = settings;
  // The own-song review looks over each built intensity; the rides themselves are downhill.
  const [reviewed, setReviewed] = useState<Intensity>(DOWNHILL_INTENSITY);
  const still = lessMotion(settings, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [built, setBuilt] = useState<readonly SongEntry[] | null>(null);
  // The player's own songs, kept on the device (ADR 11).
  const [own, setOwn] = useState<readonly SongEntry[]>([]);
  // The song being added, if one is: how far the work has got, the song once it is made, and
  // whether the painting is over and the player is looking the ride over.
  const [adding, setAdding] = useState<{
    readonly title: string;
    readonly pace: Pace;
    readonly made?: MadeSong;
    readonly painted?: boolean;
  } | null>(() =>
    opened?.file ? { title: titleOf(opened.file.name), pace: startPace(performance.now()) } : null,
  );
  const [refusal, setRefusal] = useState(opened && !opened.file ? NOT_SOUND : '');
  // The own song the player has asked to remove, until they say yes or no.
  const [removing, setRemoving] = useState<string | null>(null);
  const job = useRef<Job<MadeSong> | null>(null);
  const songs = built && [...built, ...own];

  /** Starts the making of a song from `file`, whose painting keeps `pace`. */
  const listen = useCallback(
    (file: File, pace: Pace, taken: readonly string[] | Promise<readonly string[]>) => {
      const title = titleOf(file.name);
      const started = makeSong(file, taken, (share, next) =>
        reportPace(pace, share, next, performance.now()),
      );
      job.current = started;
      started.promise.then(
        // The screen stays until the last of the wave is painted, then the ride is looked over.
        (made) => setAdding({ title, pace, made }),
        (error: unknown) => {
          if (job.current === started) setAdding(null);
          if (error instanceof Cancelled) return;
          setRefusal(
            error instanceof Error && error.name === 'Refused'
              ? error.message
              : 'That song could not be added. Something went wrong while listening to it.',
          );
        },
      );
    },
    [],
  );
  // The recording the list was opened with, and the pace its painting keeps.
  const handed = useRef(opened?.file && adding ? { file: opened.file, pace: adding.pace } : null);

  useEffect(() => {
    let gone = false;
    const kept = listOwnSongs();
    void kept.then((mine) => gone || setOwn(mine));
    // A recording handed over is listened to from the start: its painting is already shown.
    // (Read, not taken: an effect run twice in development starts it again after its cancel.)
    const first = handed.current;
    if (first) {
      listen(
        first.file,
        first.pace,
        kept.then((mine) => mine.map((song) => song.id)),
      );
    }
    void (async () => {
      let index: unknown = null;
      try {
        const response = await fetch(`${import.meta.env.BASE_URL}tracks/index.json`);
        // A server with no such file may answer with the page itself: that is no list.
        if (response.ok) index = await response.json();
      } catch {
        index = null;
      }
      if (!gone) setBuilt(songList(index));
    })();
    return () => {
      gone = true;
      job.current?.cancel();
    };
  }, [listen]);

  const add = (file: File) => {
    setRefusal('');
    const pace = startPace(performance.now());
    setAdding({ title: titleOf(file.name), pace });
    listen(
      file,
      pace,
      own.map((song) => song.id),
    );
  };
  const remove = (id: string) => {
    setRemoving(null);
    setOwn((kept) => kept.filter((song) => song.id !== id));
    void deleteOwnSong(id);
  };

  // Behind the list the autopilot rides the song last picked, or the first there is.
  const shown = songs?.find((song) => song.id === last) ?? songs?.[0];

  if (adding) {
    const { made } = adding;
    return (
      <main className="menu">
        {made && adding.painted ? (
          <ReviewScreen
            made={made}
            intensity={reviewed}
            onIntensity={setReviewed}
            still={still}
            onKeep={async (corrected) => {
              const kept = await keepSong(corrected);
              setOwn((before) => [...before, kept]);
              setAdding(null);
            }}
            onDiscard={() => setAdding(null)}
          />
        ) : (
          <PaintingWave
            title={adding.title}
            pace={adding.pace}
            finished={made !== undefined}
            still={still}
            onCancel={() => job.current?.cancel()}
            onPainted={() => setAdding({ ...adding, painted: true })}
          />
        )}
      </main>
    );
  }

  return (
    <main className="menu">
      {shown && <RidePreview {...pickedOf(shown)} still={still} maxScale={0.6} />}
      <div className="menu-top">
        <h1>Surf a Song</h1>
        <SettingsDialog settings={settings} onChange={onChange} />
      </div>
      <ul className="menu-songs" aria-label="Songs" aria-busy={songs === null}>
        {songs?.map((song) => (
          <li key={song.id}>
            <button
              type="button"
              className="menu-song"
              aria-current={song.id === last ? 'true' : undefined}
              onClick={() => onPick(pickedOf(song), song)}
            >
              <span className="menu-song-title">{song.title}</span>
              <span className="menu-song-about">
                {[song.artist, lengthLabel(song.durationSec)].filter(Boolean).join(' · ')}
              </span>
            </button>
            {song.own &&
              (removing === song.id ? (
                <p className="menu-remove" role="group" aria-label={`Remove ${song.title}?`}>
                  <span>Remove it from this device?</span>
                  <button type="button" onClick={() => remove(song.id)}>
                    Remove
                  </button>
                  <button type="button" onClick={() => setRemoving(null)}>
                    Keep
                  </button>
                </p>
              ) : (
                <button
                  type="button"
                  className="menu-remove-ask"
                  aria-label={`Remove ${song.title}`}
                  onClick={() => setRemoving(song.id)}
                >
                  ×
                </button>
              ))}
          </li>
        ))}
        {songs && (
          <li className="menu-add">
            <label className="menu-add-pick">
              <input
                type="file"
                accept={soundFileTypes()}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  // Emptied, so that picking the same file again is still a change.
                  event.currentTarget.value = '';
                  if (file) add(file);
                }}
              />
              <span>Add your own song</span>
            </label>
            {refusal && <p role="alert">{refusal}</p>}
            <p className="menu-add-note">It stays on this device. From 45 seconds to 8 minutes.</p>
          </li>
        )}
      </ul>
    </main>
  );
}
