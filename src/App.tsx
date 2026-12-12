import { lazy, Suspense, useEffect, useRef, useState } from 'react';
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

/** The first ride: the ride the app carries inside it, of synthetic song 1. */
const FIRST: Picked = { id: null, intensity: 1 };

export function App() {
  const [query] = useState(() => new URLSearchParams(window.location.search));
  // What the device kept from the last visit; null until it has been read.
  const [settings, setSettings] = useState<Settings | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  // A first visit opens on the first ride, not on the list; `?list=1` goes past it.
  const [first, setFirst] = useState(false);

  // A recording another app handed over (the native shell): the song list takes it in.
  const [opened, setOpened] = useState<{
    readonly file: File | null;
    readonly count: number;
  } | null>(null);
  const handed = useRef(false);
  useEffect(
    () =>
      onOpenedRecording((file) => {
        handed.current = true;
        setOpened((before) => ({ file, count: (before?.count ?? 0) + 1 }));
        // Whatever was on screen, the list is where a song is added.
        setPicked(null);
        setFirst(false);
      }),
    [],
  );

  useEffect(() => {
    let gone = false;
    void loadSettings().then((kept) => {
      if (gone) return;
      setSettings(kept);
      // Unless a recording was handed over meanwhile: that goes to the list.
      setFirst(!handed.current && !kept.taught && !query.has('list'));
    });
    return () => {
      gone = true;
    };
  }, [query]);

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
  if (first) {
    return (
      <GameScreen
        picked={FIRST}
        first
        settings={settings}
        onTaught={() => {
          // Asked again on every render while it holds: once is enough.
          if (!settings.taught) change({ taught: true });
        }}
        onLeave={() => {
          change({ taught: true });
          setFirst(false);
        }}
      />
    );
  }
  if (picked) {
    return <GameScreen picked={picked} settings={settings} onLeave={() => setPicked(null)} />;
  }
  return (
    <SongSelect
      key={opened?.count ?? 0}
      opened={opened}
      settings={settings}
      onChange={change}
      onPick={(next, song) => {
        change({ lastSong: song.id });
        setPicked(next);
        // The recording handed over has been dealt with: coming back to the list adds nothing.
        setOpened(null);
      }}
    />
  );
}
