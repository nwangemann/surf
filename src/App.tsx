import { lazy, Suspense, useEffect, useState } from 'react';
import { loadShare } from './core/loading.ts';
import { readSettings, type Settings } from './core/settings.ts';
import { onOpenedRecording } from './native/shell.ts';
import { loadSettings, saveSettings } from './store/settings.ts';
import { GameScreen, type Picked } from './ui/GameScreen.tsx';
import { LoadingScreen } from './ui/LoadingScreen.tsx';
import { SongSelect } from './ui/SongSelect.tsx';

const SoundCheckPage = lazy(() => import('./audio/SoundCheck.tsx'));
const CreatorCheckPage = lazy(() => import('./worker/CreatorCheck.tsx'));

/** Address parameters that open a ride directly, past the song list: for tests and exact frames. */
const DIRECT = ['course', 'intensity', 't', 'freeze', 'bot', 'tune', 'quality', 'scale', 'theme'];

export function App() {
  const [query] = useState(() => new URLSearchParams(window.location.search));
  // What the device kept from the last visit; null until it has been read.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  // Whether the ride picked shows the thumb what to do: fixed when it is picked, so that being
  // taught part way does not start the ride again.
  const [teach, setTeach] = useState(false);

  // A recording another app handed over (the native shell): the song list takes it in.
  const [opened, setOpened] = useState<{
    readonly file: File | null;
    readonly count: number;
  } | null>(null);
  useEffect(
    () =>
      onOpenedRecording((file) => {
        setOpened((before) => ({ file, count: (before?.count ?? 0) + 1 }));
        // Whatever was on screen, the list is where a song is added.
        setPicked(null);
      }),
    [],
  );

  useEffect(() => {
    let gone = false;
    void loadSettings().then((kept) => {
      if (gone) return;
      setSettings(kept);
    });
    return () => {
      gone = true;
    };
  }, []);

  if (query.has('soundcheck')) {
    return (
      <Suspense fallback={null}>
        <SoundCheckPage />
      </Suspense>
    );
  }
  const checked = query.get('creatorcheck');
  if (checked !== null) {
    return (
      <Suspense fallback={null}>
        <CreatorCheckPage song={checked} onPage={query.has('onpage')} />
      </Suspense>
    );
  }
  if (DIRECT.some((name) => query.has(name))) return <GameScreen />;
  // The page's own code is in; the device's settings are still being read.
  if (!settings) return <LoadingScreen share={loadShare('code', 0.5)} />;
  const change = (patch: Partial<Settings>) => {
    const next = readSettings({ ...settings, ...patch });
    setSettings(next);
    void saveSettings(next);
  };
  if (picked) {
    // Every visit opens on the song list. The first song a player picks shows the thumb what to do
    // (ADR 13), until it has been done or the player leaves that ride.
    return (
      <GameScreen
        picked={picked}
        settings={settings}
        teach={teach}
        onTaught={() => {
          // Asked again on every render while it holds: once is enough.
          if (!settings.taught) change({ taught: true });
        }}
        onLeave={() => {
          if (teach) change({ taught: true });
          setPicked(null);
        }}
      />
    );
  }
  return (
    <SongSelect
      key={opened?.count ?? 0}
      opened={opened}
      settings={settings}
      onChange={change}
      onPick={(next, song) => {
        change({ lastSong: song.id });
        setTeach(!settings.taught);
        setPicked(next);
        // The recording handed over has been dealt with: coming back to the list adds nothing.
        setOpened(null);
      }}
    />
  );
}
