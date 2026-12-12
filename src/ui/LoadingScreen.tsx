/**
 * The loading screen: the song's name, a calm drawing of ribbons on the sea, and how far loading
 * has come. `index.html` carries the same markup inside `#root` so it is on screen at first paint,
 * before any script; React then draws this in its place with no change to be seen.
 * `scripts/loading-screen.test.ts` keeps the two alike.
 */
export function LoadingScreen({
  title = 'Surf a Song',
  share,
}: {
  readonly title?: string;
  /** How much has loaded, 0 to 1: `loadShare` in `src/core/loading.ts`. */
  readonly share: number;
}) {
  const done = Math.min(1, Math.max(0, share));
  return (
    <div className="loading">
      <svg className="loading-drawing" viewBox="0 0 240 140" aria-hidden="true">
        <path
          className="loading-ribbon loading-ribbon-far"
          d="M-20 52 C40 36 90 64 150 50 S230 38 260 46"
        />
        <path
          className="loading-ribbon loading-ribbon-mid"
          d="M-20 80 C50 62 100 96 160 78 S230 66 260 74"
        />
        <path
          className="loading-ribbon loading-ribbon-near"
          d="M-20 112 C60 92 110 130 170 108 S230 96 260 104"
        />
      </svg>
      <h1 className="loading-title">{title}</h1>
      <div
        className="loading-line"
        role="progressbar"
        aria-label="Loading"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(done * 100)}
      >
        <div className="loading-fill" style={{ transform: `scaleX(${done})` }} />
      </div>
    </div>
  );
}
