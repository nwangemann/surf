# Dependencies

| Package                           | Why                                                          |
| --------------------------------- | ------------------------------------------------------------ |
| `react`                           | The shell around the game: menus and the heads-up display    |
| `react-dom`                       | Renders the shell in the browser                             |
| `three`                           | 3D rendering (WebGL2) for the game                           |
| `@capacitor/core`                 | The bridge between the web app and the native shell (ADR 3)  |
| `@capacitor/app`                  | Tells the page when another app hands it a recording to open |
| `@capacitor/haptics`              | The phone's haptic engine, in the native apps                |
| `@capacitor/splash-screen`        | Holds the launch screen until the first screen is drawn      |
| `@commitlint/cli`                 | Checks commit messages                                       |
| `@capacitor/android`              | The Android side of the native shell                         |
| `@capacitor/cli`                  | Creates the native projects and copies the web app into them |
| `@capacitor/ios`                  | The iOS side of the native shell                             |
| `@commitlint/config-conventional` | Conventional Commits rules for commitlint                    |
| `@playwright/test`                | Browser tests                                                |
| `@types/node`                     | Node types for config files and scripts                      |
| `@types/react`                    | React types                                                  |
| `@types/react-dom`                | React DOM types                                              |
| `@types/three`                    | three.js types                                               |
| `@vitejs/plugin-react`            | React support in Vite                                        |
| `husky`                           | Git hooks that run the checks                                |
| `oxlint`                          | Linter                                                       |
| `prettier`                        | Formatter                                                    |
| `typescript`                      | Type checker                                                 |
| `vite`                            | Dev server and bundler                                       |
| `vitest`                          | Unit tests                                                   |

## Code from other projects

| Source                                                              | What                                                                                                                                                                                                                | Licence          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| [soundscape](https://github.com/nwangemann/soundscape) at `f24b113` | `src/analysis` (music analysis) and, in `src/testset`, `score.ts`, `arrange.ts`, `synth.ts`, `wav.ts` and `pieces.ts`, with their tests. Changed here: import paths, `renderRaw` added to the synth, two lint fixes | MIT, same author |
