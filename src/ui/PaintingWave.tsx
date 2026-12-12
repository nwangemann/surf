import { useEffect, useRef } from 'react';
import { paintedShare, type Pace } from '../core/painting.ts';
import { drawPainting } from './paintingCanvas.ts';

interface PaintingWaveProps {
  /** The song being listened to. */
  readonly title: string;
  /** How far the work has got: read on every frame, changed by whoever runs the work. */
  readonly pace: Pace;
  /** The work is over: the screen goes once the last of the wave is painted. */
  readonly finished: boolean;
  readonly onPainted: () => void;
  readonly onCancel: () => void;
  /** No sway for a player who asked for less motion; the painting itself still goes on. */
  readonly still: boolean;
}

/** The share at which the wave counts as painted. */
const WHOLE = 0.995;

/**
 * The screen shown while a player's own song is listened to (ADR 11): the wave being painted,
 * one instrument's colour at a time. The picture is drawn outside React, on every frame.
 */
export function PaintingWave({
  title,
  pace,
  finished,
  onPainted,
  onCancel,
  still,
}: PaintingWaveProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const live = useRef({ finished, onPainted });
  useEffect(() => {
    live.current = { finished, onPainted };
  }, [finished, onPainted]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext('2d');
    if (!element || !context) return;
    let frame = 0;
    let told = false;
    let percent = -1;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(element.clientWidth * scale);
      const height = Math.round(element.clientHeight * scale);
      if (element.width !== width || element.height !== height) {
        element.width = width;
        element.height = height;
      }
      const share = paintedShare(pace, performance.now());
      drawPainting(context, width, height, share, now, still);
      const whole = Math.round(share * 100);
      if (whole !== percent) {
        percent = whole;
        bar.current?.setAttribute('aria-valuenow', String(whole));
      }
      if (live.current.finished && share >= WHOLE && !told) {
        told = true;
        live.current.onPainted();
      }
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [pace, still]);

  return (
    <div className="painting">
      <canvas ref={canvas} aria-hidden="true" />
      <div className="painting-words">
        <p className="painting-title">{title}</p>
        <div
          ref={bar}
          role="progressbar"
          aria-label="Painting your wave"
          aria-valuemin={0}
          aria-valuemax={100}
        >
          Painting your wave
        </div>
        <button type="button" onClick={onCancel} disabled={finished}>
          Cancel
        </button>
      </div>
    </div>
  );
}
