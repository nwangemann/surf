import { useEffect, useId, useRef, useState } from 'react';
import { createCalibration, type Calibration } from '../audio/calibration.ts';
import { CALIBRATION, nudged } from '../core/calibration.ts';

interface CalibrationProps {
  /** Called with the delay found, in milliseconds, when the player keeps it. */
  readonly onSet: (latencyMs: number) => void;
}

interface StepsProps extends CalibrationProps {
  readonly titleId: string;
  readonly onClose: () => void;
}

const signed = (ms: number) => `${ms > 0 ? '+' : ms < 0 ? '−' : ''}${Math.abs(ms)} ms`;

/**
 * The calibration's steps, alive only while its dialog is open: tap along with a click, then watch
 * a ring close on each click and move it until eye and ear agree.
 */
function Steps({ titleId, onSet, onClose }: StepsProps) {
  const [step, setStep] = useState<'intro' | 'tap' | 'check'>('intro');
  const [count, setCount] = useState(0);
  const [uneven, setUneven] = useState(false);
  const [offset, setOffset] = useState(0);
  const calibration = useRef<Calibration | null>(null);
  // The frame loop reads the delay and moves the ring without React.
  const shown = useRef(0);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(
    () => () => {
      calibration.current?.dispose();
      calibration.current = null;
    },
    [],
  );

  const start = () => {
    calibration.current ??= createCalibration(
      () => shown.current,
      (phase) => ring.current?.style.setProperty('--phase', phase.toFixed(4)),
    );
    void calibration.current.start();
    calibration.current.clearTaps();
    setCount(0);
    setUneven(false);
    setStep('tap');
  };

  const tap = (timeStamp: number) => {
    const run = calibration.current;
    if (!run) return;
    const held = run.tap(timeStamp);
    if (held < CALIBRATION.taps) return setCount(held);
    const result = run.result();
    run.clearTaps();
    setCount(0);
    if (!result?.steady) return setUneven(true);
    shown.current = result.offsetMs;
    setOffset(result.offsetMs);
    setStep('check');
  };

  const nudge = (byMs: number) => {
    shown.current = nudged(shown.current, byMs);
    setOffset(shown.current);
  };

  return (
    <>
      <h2 id={titleId}>Sound delay</h2>
      {step === 'intro' && (
        <>
          <p>
            A click will sound. Tap along with it, through the headphones or speaker you ride with.
          </p>
          <button type="button" onClick={start}>
            Start
          </button>
        </>
      )}
      {step === 'tap' && (
        <>
          <button
            type="button"
            className="calibration-pad"
            onPointerDown={(event) => tap(event.timeStamp)}
            onKeyDown={(event) => {
              if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
                tap(event.timeStamp);
              }
            }}
          >
            Tap with the click
          </button>
          <p role="status">
            {uneven && 'Those taps were uneven: keep going. '}
            {count} of {CALIBRATION.taps}
          </p>
        </>
      )}
      {step === 'check' && (
        <>
          <div className="calibration-view" aria-hidden="true">
            <div className="calibration-ring" ref={ring} />
          </div>
          <p>The ring should close as the click sounds. Move it until it does.</p>
          <div className="calibration-nudge">
            <button type="button" onClick={() => nudge(-CALIBRATION.nudgeMs)}>
              Ring earlier
            </button>
            <output aria-label="Sound delay">{signed(offset)}</output>
            <button type="button" onClick={() => nudge(CALIBRATION.nudgeMs)}>
              Ring later
            </button>
          </div>
        </>
      )}
      <div className="calibration-ends">
        <button type="button" className="quiet" onClick={onClose}>
          Cancel
        </button>
        {step === 'check' && (
          <>
            <button type="button" className="quiet" onClick={start}>
              Tap again
            </button>
            <button
              type="button"
              onClick={() => {
                onSet(offset);
                onClose();
              }}
            >
              Use this
            </button>
          </>
        )}
      </div>
    </>
  );
}

/** Finds the sound delay by ear (ADR 3), behind its button: a modal dialog over the settings. */
export function CalibrationDialog({ onSet }: CalibrationProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="quiet"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        Set by ear
      </button>
      <dialog
        ref={dialog}
        className="settings calibration"
        aria-labelledby={title}
        onClose={() => setOpen(false)}
      >
        {open && <Steps titleId={title} onSet={onSet} onClose={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}
