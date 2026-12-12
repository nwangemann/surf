import { useCallback, useRef, useState } from 'react';

/**
 * A canvas for one game at a time. A game gives its WebGL context back when it ends, and a canvas
 * whose context has been given back cannot draw again, so each game gets a canvas of its own.
 * Put `key` (the generation) on the canvas and `claim` in the effect's dependencies; the effect calls `claim()`
 * first and returns when it gives null (a new canvas has been asked for, and the effect runs again).
 */
export function useFreshCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const used = useRef(false);
  const [generation, setGeneration] = useState(0);
  const claim = useCallback((): HTMLCanvasElement | null => {
    if (used.current) {
      used.current = false;
      setGeneration(generation + 1);
      return null;
    }
    if (!ref.current) return null;
    used.current = true;
    return ref.current;
  }, [generation]);
  return { ref, generation, claim };
}
