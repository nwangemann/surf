/**
 * A state-variable filter in the trapezoidal form, stable while its cutoff moves. Used by the
 * voices, the drums and the effects.
 */

export type FilterType = 'lp' | 'bp' | 'hp';

export interface Filter {
  /** Sets the cutoff in Hz (clamped to 20 Hz – 0.45 of the rate) and the resonance. */
  set(fc: number, q: number): void;
  /** Filters one sample. */
  step(x: number): number;
  /** Clears the filter's memory. */
  reset(): void;
}

export function createFilter(type: FilterType, sampleRate: number): Filter {
  let a1 = 0;
  let a2 = 0;
  let a3 = 0;
  let k = 1;
  let ic1 = 0;
  let ic2 = 0;
  const filter: Filter = {
    set(fc, q) {
      const f = Math.min(Math.max(fc, 20), 0.45 * sampleRate);
      const g = Math.tan((Math.PI * f) / sampleRate);
      k = 1 / q;
      a1 = 1 / (1 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    },
    step(x) {
      const v3 = x - ic2;
      const v1 = a1 * ic1 + a2 * v3;
      const v2 = ic2 + a2 * ic1 + a3 * v3;
      ic1 = 2 * v1 - ic1;
      ic2 = 2 * v2 - ic2;
      return type === 'lp' ? v2 : type === 'bp' ? v1 : x - k * v1 - v2;
    },
    reset() {
      ic1 = 0;
      ic2 = 0;
    },
  };
  filter.set(1000, 0.7);
  return filter;
}
