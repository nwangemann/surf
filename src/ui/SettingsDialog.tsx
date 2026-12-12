import { useId, useRef, type ReactNode } from 'react';
import {
  RIDER_BOARDS,
  RIDER_COLOURS,
  RIDER_SOLIDS,
  type RiderBoard,
  type RiderColour,
} from '../core/riderLook.ts';
import { LATENCY_RANGE, type Settings } from '../core/settings.ts';
import { CalibrationDialog } from './CalibrationDialog.tsx';

const MOTION: readonly (readonly [Settings['motion'], string])[] = [
  ['device', 'As the device says'],
  ['less', 'Less'],
  ['full', 'Full'],
];

// How the air turns the rider (ADR 20).
const SPINS: readonly (readonly [Settings['rotation'], string])[] = [
  ['free', 'Free'],
  ['tricks', 'Set'],
];

// What there is to ride (ADR 32).
const TERRAINS: readonly (readonly [Settings['terrain'], string])[] = [
  ['normal', 'Normal'],
  ['enhanced', 'Enhanced'],
];

// What the rider wears (ADR 13).
const COLOUR_NAMES: Readonly<Record<RiderColour, string>> = {
  paper: 'Paper and ink',
  coral: 'Coral',
  amber: 'Amber',
  lime: 'Lime',
  teal: 'Teal',
  blue: 'Blue',
  violet: 'Violet',
  world: 'Match the world',
  'tie-dye': 'Tie-dye',
  psychedelic: 'Psychedelic',
};

// What the rider stands on (ADR 13).
const BOARD_NAMES: Readonly<Record<RiderBoard, string>> = {
  quaver: 'Quaver',
  disc: 'Vinyl record',
  waveform: 'Waveform',
};

/** What a colour looks like on the rider's shirt, as a CSS background. */
function colourBackground(colour: RiderColour): string {
  if (colour === 'paper') return '#f4f0ff';
  if (colour === 'world') {
    return 'conic-gradient(oklch(0.66 0.13 25), oklch(0.66 0.13 130), oklch(0.66 0.13 250), oklch(0.66 0.13 25))';
  }
  if (colour === 'tie-dye') {
    return 'radial-gradient(circle at 30% 30%, oklch(0.8 0.1 340), transparent 55%), radial-gradient(circle at 70% 65%, oklch(0.8 0.1 200), transparent 60%), oklch(0.85 0.09 95)';
  }
  if (colour === 'psychedelic') {
    return 'conic-gradient(oklch(0.7 0.16 0), oklch(0.7 0.16 90), oklch(0.7 0.16 180), oklch(0.7 0.16 270), oklch(0.7 0.16 360))';
  }
  return `oklch(0.66 0.13 ${RIDER_SOLIDS[colour]})`;
}

/** A small picture of the rider's shirt in a colour: a round-shouldered torso on a board. */
function ColourPicture({ option: colour }: { readonly option: RiderColour }) {
  return (
    <span className="settings-picture" aria-hidden="true">
      <span className="settings-shirt" style={{ background: colourBackground(colour) }} />
    </span>
  );
}

/** A small picture of a board from above. */
function BoardPicture({ option: board }: { readonly option: RiderBoard }) {
  return (
    <span className="settings-picture" aria-hidden="true">
      <svg viewBox="0 0 48 48" width="48" height="48" fill="currentColor" stroke="none">
        {board === 'quaver' && (
          <>
            <ellipse cx="14" cy="34" rx="8" ry="5.5" transform="rotate(-20 14 34)" />
            <rect x="20" y="9" width="3.5" height="25" rx="1.5" />
            <path d="M23 9 C31 12 36 18 34 27 C32 20 28 17 23 16 Z" />
          </>
        )}
        {board === 'disc' && (
          <>
            <circle cx="24" cy="24" r="19" />
            <circle cx="24" cy="24" r="13" fill="none" stroke="#1b1464" strokeOpacity="0.35" />
            <circle cx="24" cy="24" r="5" fill="#1b1464" />
          </>
        )}
        {board === 'waveform' &&
          [4, 9, 16, 24, 14, 20, 8, 4].map((h, i) => (
            <rect key={i} x={4 + i * 5.4} y={24 - h} width="3.4" height={h * 2} rx="1.5" />
          ))}
      </svg>
    </span>
  );
}

/** Moves a strip sideways so `item` sits in its middle, as near as the strip's ends allow. */
function centre(strip: HTMLElement, item: HTMLElement, behavior: ScrollBehavior): void {
  strip.scrollTo({ left: item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2, behavior });
}

/** Brings a picked item fully into its strip, clear of the faded ends, if it is cut off. */
function reveal(strip: HTMLElement, item: HTMLElement): void {
  const margin = parseFloat(getComputedStyle(strip).scrollPaddingInlineStart) || 0;
  const left = item.offsetLeft - margin;
  const right = item.offsetLeft + item.offsetWidth + margin - strip.clientWidth;
  if (strip.scrollLeft > left) strip.scrollTo({ left });
  else if (strip.scrollLeft < right) strip.scrollTo({ left: right });
}

interface PictureRowProps<T extends string> {
  readonly legend: string;
  readonly name: string;
  readonly options: readonly T[];
  readonly value: T;
  readonly label: (option: T) => string;
  readonly Picture: (props: { readonly option: T }) => ReactNode;
  readonly onPick: (option: T) => void;
}

/**
 * One setting chosen by picture: its name, then a strip of pictures that scrolls sideways on its
 * own. The pictures are a radio group, so arrow keys and screen readers treat it as one choice.
 */
function PictureRow<T extends string>({
  legend,
  name,
  options,
  value,
  label,
  Picture,
  onPick,
}: PictureRowProps<T>) {
  return (
    <fieldset className="settings-row">
      <legend>{legend}</legend>
      <div className="settings-strip">
        {options.map((option) => (
          <label key={option} className="settings-pick">
            <input
              type="radio"
              name={name}
              checked={value === option}
              onChange={(event) => {
                onPick(option);
                const item = event.currentTarget.parentElement;
                const strip = item?.parentElement;
                if (item && strip) reveal(strip, item);
              }}
            />
            <Picture option={option} />
            <span className="settings-pick-name">{label(option)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface SettingsDialogProps {
  readonly settings: Settings;
  readonly onChange: (change: Partial<Settings>) => void;
}

/** The settings, behind their button: a modal dialog, closed by its button, Esc or the back gesture. */
export function SettingsDialog({ settings, onChange }: SettingsDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();

  const open = () => {
    const panel = dialog.current;
    if (!panel) return;
    panel.showModal();
    panel.querySelector('.settings-body')?.scrollTo({ top: 0, behavior: 'instant' });
    // Each strip opens on its current choice, with its neighbours either side.
    for (const strip of panel.querySelectorAll<HTMLElement>('.settings-strip')) {
      const item = strip.querySelector<HTMLElement>('input:checked')?.parentElement;
      if (item) centre(strip, item, 'instant');
    }
  };

  return (
    <>
      <button type="button" className="menu-settings" onClick={open}>
        Settings
      </button>
      <dialog ref={dialog} className="settings settings-panel" aria-labelledby={title}>
        <h2 id={title}>Settings</h2>
        <div className="settings-body">
          <fieldset className="settings-group">
            <legend>Motion</legend>
            {MOTION.map(([value, name]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="motion"
                  checked={settings.motion === value}
                  onChange={() => onChange({ motion: value })}
                />
                {name}
              </label>
            ))}
          </fieldset>
          <fieldset className="settings-group">
            <legend>Spins</legend>
            {SPINS.map(([value, name]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="rotation"
                  checked={settings.rotation === value}
                  onChange={() => onChange({ rotation: value })}
                />
                {name}
              </label>
            ))}
          </fieldset>
          <fieldset className="settings-group">
            <legend>Terrain</legend>
            {TERRAINS.map(([value, name]) => (
              <label key={value}>
                <input
                  type="radio"
                  name="terrain"
                  checked={settings.terrain === value}
                  onChange={() => onChange({ terrain: value })}
                />
                {name}
              </label>
            ))}
          </fieldset>
          <div className="settings-group">
            <label>
              <input
                type="checkbox"
                checked={settings.rotationCounter}
                onChange={(event) => onChange({ rotationCounter: event.target.checked })}
              />
              Rotation counter
            </label>
          </div>
          <PictureRow
            legend="Rider's colours"
            name="riderColour"
            options={RIDER_COLOURS}
            value={settings.riderColour}
            label={(colour) => COLOUR_NAMES[colour]}
            Picture={ColourPicture}
            onPick={(riderColour) => onChange({ riderColour })}
          />
          <PictureRow
            legend="Board"
            name="riderBoard"
            options={RIDER_BOARDS}
            value={settings.riderBoard}
            label={(board) => BOARD_NAMES[board]}
            Picture={BoardPicture}
            onPick={(riderBoard) => onChange({ riderBoard })}
          />
          <div className="settings-group">
            <label>
              <input
                type="checkbox"
                checked={settings.helmet}
                onChange={(event) => onChange({ helmet: event.target.checked })}
              />
              Helmet to match the world
            </label>
          </div>
          <div className="settings-group">
            <label>
              <input
                type="checkbox"
                checked={settings.leftHanded}
                onChange={(event) => onChange({ leftHanded: event.target.checked })}
              />
              Left-handed
            </label>
            <label className="settings-number">
              Sound delay, in milliseconds
              <input
                type="number"
                inputMode="numeric"
                min={LATENCY_RANGE.min}
                max={LATENCY_RANGE.max}
                step={5}
                value={settings.latencyMs}
                onChange={(event) => onChange({ latencyMs: event.target.valueAsNumber })}
              />
            </label>
            <div className="settings-by-ear">
              <CalibrationDialog onSet={(latencyMs) => onChange({ latencyMs })} />
            </div>
          </div>
        </div>
        <form method="dialog" className="settings-foot">
          <button type="submit">Done</button>
        </form>
      </dialog>
    </>
  );
}
