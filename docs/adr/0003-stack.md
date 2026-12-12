# 3. Stack: web technology in a phone shell

- Status: accepted
- Date: 2026-12-09

## Context

The game targets phones, in portrait. The choice of engine decides how the work is checked, how the music analysis is shared between build time and the device, and what it costs to run.

## Decision

| Layer        | Choice                                                                                                                           | Why                                                                                                         |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| App          | Vite 8, React 19, strict TypeScript 7 (the `new-web-project` baseline)                                                           | Existing tooling, check command, hooks and skills. React is for the shell and HUD only                      |
| Game render  | three.js, imperative, WebGL2. Not React Three Fiber inside the loop                                                              | Full control of the frame; no reconciler cost; zero allocation per frame is easier to hold                  |
| Audio        | Web Audio: `AudioBufferSourceNode` for music, small buffer pool for effects                                                      | The only web clock precise enough to sync to                                                                |
| Analysis     | `soundscape/src/core` modules copied into `src/analysis` (onset, beat, downbeat, phase, compound, sections, envelope, dsp, mono) | Already written, tested and measured; pure TS, runs in Node and in a Worker; MIT, same author               |
| Storage      | IndexedDB for progress and courses; OPFS for imported audio (phase 2)                                                            | No backend                                                                                                  |
| Mobile shell | PWA first; Capacitor for iOS and Android once the game is good                                                                   | Native haptics, file import, store presence, without a second codebase                                      |
| Backend      | None, in both phases                                                                                                             | Zero run cost. The player's audio never leaves the device, which also removes the copyright-hosting problem |

**Alternatives weighed.**

- _Unity or Godot:_ best native performance and haptics. Costs: a new toolchain with none of this project's checks, work that cannot be verified in a browser preview, and the analysis code would be rewritten in another language. Reconsider only if the performance budget (ADR 0009) cannot be met on a device.
- _Native Swift (Metal/SceneKit):_ iOS only, and the same analysis rewrite.
- _Expo with expo-gl/three:_ GL layer is the weak point; worse than a WebView for shader-heavy work.
- _WebGPU:_ attractive, but WebGL2 is the safe baseline for WKWebView and headless Chromium. Keep shaders in a form that can move later; revisit after the first release.

**Known web-on-phone risks and their answers.**

| Risk                                                       | Answer                                                                                                                      |
| ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Audio output latency (worst with Bluetooth: 150 to 300 ms) | Song time subtracts `outputLatency`; a calibration screen stores a per-device offset (tap to the beat, then nudge a visual) |
| iOS silent switch mutes Web Audio                          | Set `navigator.audioSession.type = 'playback'`; in Capacitor set the AVAudioSession category natively                       |
| Decoded song in memory (4 min stereo ≈ 85 MB)              | Cap songs at 8 minutes; decode once; release on exit; ship AAC `.m4a` at about 160 kbps                                     |
| No `navigator.vibrate` on iOS                              | Capacitor Haptics in the native shell; a no-op on the web                                                                   |
| Thermal throttling in long sessions                        | Dynamic resolution scaling (0.6 to 1.0 of DPR, DPR capped at 2), driven by measured frame time                              |
| Streaming services                                         | Not possible: Spotify and Apple Music give no raw audio. Phase 2 is file import only. Say so in the UI                      |

**As built: the calibration.** In the settings, "Set by ear" plays a click every 0.8 s through the audio engine. The player taps along twelve times; the first two taps are left out, and the delay is the middle of the rest (`src/core/calibration.ts`). A tap cannot say which click it answered, so the answer lies within one period, which is why the clicks are 0.8 s apart: the range of delays kept is −300 to 500 ms. The second step shows a ring closing on a mark as each click is heard, moved in steps of 10 ms. A hand taps a little ahead of a click it expects and a touch screen reports a touch a little late; the second step is there to take out whatever of the two is left. The result is one number for the device, not one for each pair of headphones: changing to Bluetooth means setting it again. It has been checked by arithmetic and by scripted taps, not yet by ear on a phone.

## Consequences

The game depends on WKWebView and Chrome for Android for audio timing and GPU performance; both are measured against a budget (ADR 0009) and the engine choice is revisited only if that budget cannot be met.

**As built: the installed app.** The game is a web app that can be put on the home screen and then plays with no network.

- **The manifest** (`public/manifest.webmanifest`) asks for the whole screen in portrait (`fullscreen`, falling back to `standalone`, which is what iOS gives), with the game's dark blue behind the launch. The icons in `public/icons` are drawn from the mark in `public/favicon.svg` by `npm run icons`: 192 and 512 px, a full-bleed one for Android's masks, and one of 180 px for iOS.
- **The service worker** is hand-written (`src/offline/sw.js`, about a hundred lines, no library). The build writes it out as `sw.js` with the list of the shell's files filled in (`scripts/offline-plugin.ts`). Only a built app registers it (`src/offline/register.ts`): the dev server is never answered from a cache.
- **What is kept.** The shell (the page, scripts, styles, icons, the built-in first ride) is fetched when the worker is installed, under a name that changes with every build, and answered from there. Everything under `tracks/` (the song list, the rides, the songs' sound) is asked of the network first and kept as it passes, so a rebuilt song is never stale online and **a song that has been played once can be played offline**. Songs never played are not fetched ahead: a song's sound is the large part (megabytes each), and fetching ten of them unasked on a first visit over a phone network is not the game's to decide. The page itself is asked of the network first, so a new build shows on the next visit with a network.
- **Updating.** A new build's worker waits until every page of the old one is closed, then takes over and drops the old shell. A page is never served scripts from two builds.
- **The first visit.** The worker takes charge after the page has loaded, so the page asks once more, through the worker, for every song file that did not come through it, to have them kept. That covers files still on their way when the worker took over (a ride picked as the page loads), which finish after it and would otherwise never be kept.
- **Kept files are found by address alone** (`ignoreVary`): a server that marks its answers `Vary: Origin` (Vite's preview does) otherwise hides a kept script from the page that asks for it.

Checked in Chromium by a browser test that plays a song, cuts the network, reloads and plays it again. Not yet checked: installing to a home screen on iOS or Android, how the launch looks there, and how much the browser lets the game keep (the synthetic songs ship as AAC, 0.6 to 0.8 MB each; see "As built: loading").

**As built: loading.** A loading screen is painted at first paint from `index.html` alone, before any script, and React takes it over unchanged; the game shows it with the song's name until the ride can be started. The renderer (three.js and everything that draws) is its own chunk, fetched from the moment the game opens alongside the ride and the song's bytes, and the song is decoded before the tap, so the tap only resumes the audio engine. Measured on a slowed network at phone size (`npm run measure:load`): on 4G the screen came at 0.97 s before and 0.39 s after; the song now plays 0.05 s after the tap instead of about 4.9 s after it, and the whole wait (about 6 s on 4G, 28 s on 3G) is spent on the screen, nearly all of it on the 4.3 MB uncompressed song. The songs then went out as AAC in MPEG-4 (`.m4a`, about a sixth of the WAV; Baseline in mobile Safari and Chrome for Android), which brought the whole wait to 2.1 s on 4G and 8 s on 3G; the WAV is still written beside it for the tools, and the build leaves it out, so the app and the native bundles carry each song once. Chromium was seen to trim the encoder's start delay exactly. Not yet timed, or the AAC heard, on a real phone.

**As built: the native shell.** The same built web app runs inside an iOS and an Android app made with Capacitor 9 (`capacitor.config.ts`, `ios/`, `android/`). `npm run native` builds the web app and copies it into both; the iOS project takes its packages through Swift Package Manager, with no CocoaPods.

- **The identifier is a placeholder,** `com.example.surfasong`. It is in `capacitor.config.ts`, the Xcode project's build settings, and `android/app/build.gradle` with the folder of `MainActivity.java`.
- **What the shell adds** is in `src/native/shell.ts`, and does nothing in a browser:
  - **Haptics.** `deviceHaptics()` gives the game a `Haptics` (ADR 13) whose three taps are the Haptics plugin's light, medium and heavy impacts. The plugin is loaded only in the app. On the web there is still no tap, on Android too, where `navigator.vibrate` could give a cruder one.
  - **The launch screen** stays up until the page has drawn its first screen, then fades (`showApp`, the Splash Screen plugin): the launch colour, the mark, then the game, with no blank page between.
- **The audio session.** The iOS app sets the `playback` category before the page loads (`AppDelegate.swift`), so the song plays with the silent switch on and takes over from other music. The page asks for the same wherever `navigator.audioSession` exists (`src/audio/engine.ts`), which covers Safari and the installed web app. Android needs nothing.
- **A song's sound is asked for as a range in the iOS app** (`soundRequest`). Capacitor's file handler answers a plain request for a media file without a status, which `fetch` reads as a failure; a request for the whole file as a range gets a proper answer.
- **Portrait only, iPhone only, no status bar** on iOS; portrait only on Android. The service worker is not registered in the apps: they carry their own files.
- **Icons and launch images** for both are drawn from the one mark by `npm run icons`.
- **Songs ride in the app's bundle:** whatever `public/tracks` holds when `npm run native` runs.

Checked in the iOS simulator (iPhone 17, iOS 26.5): the app builds, shows the launch screen, opens on the first ride, loads the song and rides, within the safe area. Not checked: sound and the silent switch, haptics, and frame rate, which need a real phone; and the whole Android project, which has not been built (no Android SDK on the development machine).
