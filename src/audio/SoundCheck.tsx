import { useEffect, useState } from 'react';
import type { RideCourse } from '../core/types.ts';
import { createSoundCheck, type SoundCheck, type SoundCheckReport } from './soundcheck.ts';

declare global {
  interface Window {
    /** The running sound check, for the browser tests. */
    surfSoundCheck?: SoundCheck;
  }
}

const ms = (seconds: number) => `${(seconds * 1000).toFixed(1)} ms`;

/** A page for checking that the song clock and the sound agree, by figures and by ear. */
export default function SoundCheckPage() {
  const [check, setCheck] = useState<SoundCheck | null>(null);
  const [problem, setProblem] = useState('');
  const [report, setReport] = useState<SoundCheckReport | null>(null);
  const [lag, setLag] = useState('');

  useEffect(() => {
    let made: SoundCheck | null = null;
    let gone = false;
    void (async () => {
      try {
        const { default: course } = await import('../core/__fixtures__/sunrise.ride.json');
        const url = `${import.meta.env.BASE_URL}tracks/synth-01-sunrise.m4a`;
        made = await createSoundCheck(course as unknown as RideCourse, url);
        if (gone) return made.dispose();
        window.surfSoundCheck = made;
        setCheck(made);
      } catch (error) {
        setProblem(error instanceof Error ? error.message : String(error));
      }
    })();
    return () => {
      gone = true;
      made?.dispose();
      delete window.surfSoundCheck;
    };
  }, []);

  useEffect(() => {
    if (!check) return;
    const timer = setInterval(() => setReport(check.report()), 200);
    return () => clearInterval(timer);
  }, [check]);

  if (problem) return <p role="alert">{problem}</p>;
  if (!check) return <p>Loading the song…</p>;

  const measure = () => {
    const result = check.measureLag();
    setLag(
      result ? `${ms(result.lag)} (match ${result.strength.toFixed(2)})` : 'too quiet to tell',
    );
  };

  return (
    <main className="shell soundcheck">
      <h1>Sound check</h1>
      <p>
        <button type="button" onClick={() => void check.start()}>
          Start
        </button>{' '}
        <button type="button" onClick={() => check.pause()}>
          Pause
        </button>{' '}
        <button type="button" onClick={() => check.resume()}>
          Resume
        </button>
      </p>
      <p>
        <label>
          <input type="checkbox" onChange={(event) => check.setMetronome(event.target.checked)} />{' '}
          Click on every beat
        </label>
      </p>
      {report && (
        <dl>
          <dt>Song time</dt>
          <dd data-testid="song-time">{report.songTime.toFixed(2)} s</dd>
          <dt>Clock against audio</dt>
          <dd>
            mean {ms(report.meanError)}, worst {ms(report.maxError)} over {report.frames} frames
          </dd>
          <dt>At beats</dt>
          <dd>
            mean {ms(report.meanBeatError)} over {report.beatsCrossed} beats
          </dd>
          <dt>Output latency reported</dt>
          <dd>{ms(report.outputLatency)}</dd>
        </dl>
      )}
      <p>
        <button type="button" onClick={measure}>
          Measure sound against clock
        </button>{' '}
        <output>{lag}</output>
      </p>
    </main>
  );
}
