import { useEffect, useState } from 'react';
import { hashString } from '../core/rng.ts';
import { createCreator, type Spawn } from './client.ts';
import { handle } from './creator.ts';
import { decodeForAnalysis } from './decode.ts';

interface Result {
  readonly decodeMs: number;
  readonly seconds: number;
  /** Each step of the analysis and the seconds it took, in the order they ran. */
  readonly steps: readonly (readonly [string, number])[];
  readonly compileMs: number;
  readonly summary: string;
  readonly problems: readonly string[];
}

/**
 * Stands in for the worker and does its work on the page's own thread. For measuring only: the
 * DevTools processor throttle slows a page and does not reach a worker.
 */
const onPageThread: Spawn = (onMessage) => ({
  post: (request) => handle(request, onMessage),
  terminate: () => undefined,
});

/**
 * A page for checking and timing the creator's worker (`?creatorcheck=<song id>`): it decodes a
 * built song (`tracks/<id>.m4a`, the file the game plays), has the worker analyse it and make a ride at the middle
 * intensity, and shows each step as it ends, how long each took and what came of it. The figures
 * are also in `data-times`, for `npm run measure:creator`. With `&onpage=1` the work is done on
 * the page's thread instead of in the worker.
 */
export default function CreatorCheckPage({ song, onPage }: { song: string; onPage: boolean }) {
  const [stage, setStage] = useState('decoding');
  const [result, setResult] = useState<Result | null>(null);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    const creator = onPage ? createCreator(onPageThread) : createCreator();
    let gone = false;
    void (async () => {
      try {
        if (!/^[\w-]+$/.test(song)) throw new Error(`"${song}" is not a song's name.`);
        const response = await fetch(`${import.meta.env.BASE_URL}tracks/${song}.m4a`);
        const missing = new Error(`There is no song called "${song}" here.`);
        if (!response.ok) throw missing;
        const bytes = await response.arrayBuffer();
        const fetched = performance.now();
        // A server with no such file may answer with the page itself, which is not sound.
        const mix = await decodeForAnalysis(bytes).catch(() => {
          throw missing;
        });
        const durationSec = mix.left.length / mix.sampleRate;
        const began = performance.now();
        const steps: [string, number][] = [];
        let last = began;
        const analysis = await creator.analyse(mix, (step) => {
          const now = performance.now();
          steps.push([step, (now - last) / 1000]);
          last = now;
          if (!gone) setStage(step);
        }).promise;
        const analysed = performance.now();
        const { ride, problems } = await creator.compile(analysis, {
          id: song,
          title: song,
          artist: '',
          seed: hashString(song),
          intensity: 1,
        }).promise;
        if (gone) return;
        setResult({
          decodeMs: began - fetched,
          steps,
          seconds: (analysed - began) / 1000,
          compileMs: performance.now() - analysed,
          summary:
            `${Math.round(durationSec)} s of sound, ${analysis.tempo.toFixed(1)} beats a minute, ` +
            `${analysis.sections.length} sections, ribbons: ${ride.ribbons.map((r) => r.role).join(', ')}`,
          problems,
        });
        setStage('done');
      } catch (error) {
        if (!gone) setProblem(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      gone = true;
      creator.dispose();
    };
  }, [song, onPage]);

  if (problem) return <p role="alert">{problem}</p>;
  return (
    <main
      className="shell creator-check"
      data-stage={stage}
      data-times={result ? JSON.stringify(result) : undefined}
    >
      <h1>Creator check</h1>
      <p role="status">{stage}</p>
      {result && (
        <>
          <p>
            Decoded in {result.decodeMs.toFixed(0)} ms. Analysed in {result.seconds.toFixed(2)} s;
            ride made and checked in {result.compileMs.toFixed(0)} ms.
          </p>
          <p>{result.steps.map(([step, took]) => `${step} ${took.toFixed(2)} s`).join(', ')}</p>
          <p>{result.summary}</p>
          <p>{result.problems.length === 0 ? 'Good to ride.' : result.problems.join('; ')}</p>
        </>
      )}
    </main>
  );
}
