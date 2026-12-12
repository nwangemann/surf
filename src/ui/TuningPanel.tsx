import { useState } from 'react';
import type { Role } from '../core/layers.ts';
import { CHARACTERS, RIDE, type Character, type RideTuning } from '../core/rideTuning.ts';
import type { CharacterOverrides, RideGame } from '../game/rideGame.ts';

/**
 * The ride's values that are single numbers and take effect at once. The layout values (ribbon
 * widths, gaps, terraces) are left out: they shape the ride's file when it is built, not the
 * surface made from it.
 */
type Key = { [K in keyof RideTuning]: RideTuning[K] extends number ? K : never }[keyof RideTuning];
const LAYOUT = new Set<string>([
  'ribbonMin',
  'ribbonMax',
  'ribbonAlone',
  'ribbonField',
  'ribbonGap',
  'ribbonBase',
  'terrace',
  'settleBars',
  'riseBars',
  'riseSeconds',
]);
const KEYS = (Object.keys(RIDE) as Key[]).filter(
  (key) => typeof RIDE[key] === 'number' && !LAYOUT.has(key),
);
/** What shapes an instrument's ribbon. `cross` is 0 for level, 1 for a dome, 2 for a ridge. */
const SHAPES = ['swell', 'smooth', 'crest', 'crestHalf', 'cross'] as const;
type Shape = (typeof SHAPES)[number];

interface Values {
  readonly ride: Partial<Record<Key, number>>;
  readonly characters: Partial<Record<Role, Partial<Record<Shape, number>>>>;
}
const NONE: Values = { ride: {}, characters: {} };

/** The values that differ from the defaults, as the JSON to paste back into the code. */
function exported(values: Values): string {
  const changed: Record<string, unknown> = Object.fromEntries(
    Object.entries(values.ride).filter(([key, value]) => value !== RIDE[key as Key]),
  );
  const characters: Record<string, Record<string, number>> = {};
  for (const [role, shapes] of Object.entries(values.characters)) {
    const kept = Object.entries(shapes).filter(
      ([shape, value]) => value !== CHARACTERS[role as Role][shape as Shape],
    );
    if (kept.length > 0) characters[role] = Object.fromEntries(kept);
  }
  if (Object.keys(characters).length > 0) changed['characters'] = characters;
  return JSON.stringify(changed, null, 2);
}

/** Reads pasted JSON of the exported shape, keeping only values the panel knows. */
function parsed(text: string, roles: readonly Role[]): { values: Values; count: number } {
  const source = JSON.parse(text) as Record<string, unknown>;
  let count = 0;
  const ride: Partial<Record<Key, number>> = {};
  for (const key of KEYS) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      ride[key] = value;
      count++;
    }
  }
  const characters: Partial<Record<Role, Partial<Record<Shape, number>>>> = {};
  const given = (source['characters'] ?? {}) as Record<string, Record<string, unknown> | undefined>;
  for (const role of roles) {
    for (const shape of SHAPES) {
      const value = given[role]?.[shape];
      if (typeof value === 'number' && Number.isFinite(value)) {
        characters[role] = { ...characters[role], [shape]: value };
        count++;
      }
    }
  }
  return { values: { ride, characters }, count };
}

/** The number typed, or null for an empty or unfinished one. */
function number(text: string): number | null {
  const value = Number(text);
  return text === '' || !Number.isFinite(value) ? null : value;
}

function Field(props: { name: string; value: number; onChange: (text: string) => void }) {
  return (
    <label>
      <span>{props.name}</span>
      <input
        type="number"
        step="any"
        inputMode="decimal"
        defaultValue={props.value}
        key={String(props.value)}
        onBlur={(event) => props.onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') props.onChange(event.currentTarget.value);
          // The game's own keys must not act while a value is typed.
          event.stopPropagation();
        }}
        onKeyUp={(event) => event.stopPropagation()}
      />
    </label>
  );
}

/**
 * The debug tuning panel (`?tune=1`): every number that decides the feel of the ride and the
 * shape of each instrument's ribbon, editable while the game runs, and exportable as JSON so
 * tuning by hand never needs a code change (ADR 13).
 */
export function TuningPanel({ game }: { game: RideGame }) {
  const [values, setValues] = useState<Values>(NONE);
  const [pasted, setPasted] = useState('');
  const [note, setNote] = useState('');

  const apply = (next: Values) => {
    setValues(next);
    game.setTuning(next.ride, next.characters as CharacterOverrides);
  };
  const change = (key: Key, text: string) => {
    const value = number(text);
    if (value !== null) apply({ ...values, ride: { ...values.ride, [key]: value } });
  };
  const shape = (role: Role, name: Shape, text: string) => {
    const value = number(text);
    if (value === null) return;
    apply({
      ...values,
      characters: { ...values.characters, [role]: { ...values.characters[role], [name]: value } },
    });
  };
  const load = () => {
    try {
      const { values: read, count } = parsed(pasted, game.roles);
      const characters = { ...values.characters };
      for (const role of game.roles) {
        if (read.characters[role])
          characters[role] = { ...characters[role], ...read.characters[role] };
      }
      apply({ ride: { ...values.ride, ...read.ride }, characters });
      setNote(`Applied ${count} values`);
    } catch {
      setNote('That is not JSON');
    }
  };

  return (
    <details className="tuning">
      <summary>Tuning</summary>
      <div className="tuning-list">
        {KEYS.map((key) => (
          <Field
            key={key}
            name={key}
            value={values.ride[key] ?? RIDE[key]}
            onChange={(text) => change(key, text)}
          />
        ))}
        {game.roles.map((role) => (
          <fieldset key={role}>
            <legend>{role}</legend>
            {SHAPES.map((name) => (
              <Field
                key={name}
                name={`${role} ${name}`}
                value={values.characters[role]?.[name] ?? (CHARACTERS[role] as Character)[name]}
                onChange={(text) => shape(role, name, text)}
              />
            ))}
          </fieldset>
        ))}
      </div>
      <label className="tuning-json">
        <span>Changed values</span>
        <textarea readOnly rows={4} value={exported(values)} aria-label="Changed values as JSON" />
      </label>
      <label className="tuning-json">
        <span>Paste values to apply</span>
        <textarea rows={3} value={pasted} onChange={(event) => setPasted(event.target.value)} />
      </label>
      <button type="button" onClick={load}>
        Apply
      </button>{' '}
      <button type="button" onClick={() => apply(NONE)}>
        Reset
      </button>{' '}
      <output>{note}</output>
    </details>
  );
}
