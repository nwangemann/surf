/**
 * What the native shell gives the game that a browser does not (ADR 3, "As built: the native
 * shell"): the phone's haptic engine, a launch screen to take away, and recordings handed over
 * by other apps. In a browser every
 * function here does nothing, and the plugins' code is not fetched.
 */
import { Capacitor } from '@capacitor/core';
import { noHaptics, type Haptics } from '../core/haptics.ts';
import { openedFileName } from '../core/ownSongs.ts';

/** Whether the page is running inside the iOS or Android app. */
export const isNative = (): boolean => Capacitor.isNativePlatform();

/**
 * How a song's sound is asked for. In the iOS app the shell answers a plain request for a sound
 * file without a status, which `fetch` reads as a failure; asked for as a range (here, all of it)
 * the same file comes with one. Everywhere else the request is plain, and must be: a ranged answer
 * cannot be kept for offline use.
 */
export function soundRequest(): RequestInit {
  return Capacitor.getPlatform() === 'ios' ? { headers: { Range: 'bytes=0-' } } : {};
}

/** The endings of the sound files a player may pick. */
const SOUND_ENDINGS = '.mp3,.m4a,.aac,.wav,.flac,.ogg,.aif,.aiff';

/**
 * What the "Add your own song" file input accepts. Everywhere but the iOS app that is any sound,
 * by kind and by ending. In the iOS app the kind is left out: asked for `audio/*`, its web view
 * first offers the photo library and the camera, and only then the files; asked for endings
 * alone it opens the files at once, with everything else greyed.
 */
export function soundFileTypes(): string {
  return Capacitor.getPlatform() === 'ios' ? SOUND_ENDINGS : `audio/*,${SOUND_ENDINGS}`;
}

/**
 * The hand's taps: the phone's haptic engine in the app, nothing in a browser. The plugin is
 * loaded on the first call, so the first tap may come a moment late; none of them is waited for.
 */
export function deviceHaptics(): Haptics {
  if (!isNative()) return noHaptics;
  const plugin = import('@capacitor/haptics');
  // A phone with no haptic engine, or one switched off: nothing to feel, nothing to report.
  plugin.catch(() => {});
  return {
    impact(level) {
      plugin
        .then(({ Haptics, ImpactStyle }) => {
          // The game's three taps, lightest first, are the plugin's three impact styles.
          const styles = [ImpactStyle.Light, ImpactStyle.Medium, ImpactStyle.Heavy];
          return Haptics.impact({ style: styles[level - 1] ?? ImpactStyle.Light });
        })
        .catch(() => {});
    },
  };
}

/**
 * Takes the launch screen away, once the page has drawn its first screen: the app opens from its
 * launch colour into the game with no blank page between.
 */
export function showApp(): void {
  if (!isNative()) return;
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      import('@capacitor/splash-screen')
        .then(({ SplashScreen }) => SplashScreen.hide({ fadeOutDuration: 250 }))
        .catch(() => {});
    }),
  );
}

/**
 * Recordings the phone hands the app: "Open in Surf a Song" from Files or another app's share
 * sheet on iOS, "Open with" on Android (ADR 11). `take` is given each as a file, read from where
 * the phone put it; one that cannot be read is given as null, so that it can be said. Returns
 * what stops the listening. In a browser nothing is ever handed over.
 */
export function onOpenedRecording(take: (file: File | null) => void): () => void {
  if (!isNative()) return () => {};
  let stopped = false;
  let listening: { remove(): Promise<void> } | null = null;
  // The address the app was started with can come twice: asked for, and as an event.
  let last = '';
  const open = async (address: string | undefined) => {
    const name = address === undefined ? null : openedFileName(address);
    if (stopped || address === undefined || name === null || address === last) return;
    last = address;
    try {
      const response = await fetch(Capacitor.convertFileSrc(address), soundRequest());
      if (!response.ok) throw new Error(String(response.status));
      const sound = await response.blob();
      if (!stopped) take(new File([sound], name, { type: sound.type }));
    } catch {
      if (!stopped) take(null);
    }
  };
  import('@capacitor/app')
    .then(async ({ App }) => {
      listening = await App.addListener('appUrlOpen', (event) => void open(event.url));
      if (stopped) void listening.remove();
      void open((await App.getLaunchUrl())?.url);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    void listening?.remove();
  };
}
