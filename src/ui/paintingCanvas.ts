/**
 * The picture on the progress screen (ADR 11): the wave being painted. Six strokes, one in each
 * instrument's colour, run from the bottom of the screen away to a horizon, and each is laid
 * down from the near end while the song is listened to, one colour arriving at a time.
 */
import { ROLES } from '../core/layers.ts';
import { strokeShare } from '../core/painting.ts';
import { songPalette, toHex } from '../core/palette.ts';

/** Before a song's key is known the wave is painted in the palette of no key. */
const PALETTE = songPalette(280);
const STROKES = ROLES.map((role) => ({
  body: toHex(PALETTE.roles[role].body),
  shadow: toHex(PALETTE.roles[role].shadow),
  glow: toHex(PALETTE.roles[role].glow),
}));
const PAPER = toHex(PALETTE.paper);
const SUN = toHex(PALETTE.roles.vocals.glow);
const SEA = toHex(PALETTE.roles.bass.body);

/** The order the strokes lie in across the screen, by the order they arrive in: middle first. */
const PLACE = [2, 3, 1, 4, 0, 5];
/** The horizon, as a share of the height from the top. */
const HORIZON = 0.2;
const STEPS = 48;

/**
 * Draws the wave with `share` of it painted (0–1) at `time` milliseconds; the strokes sway a
 * little with time unless `still`. `width` and `height` are the canvas's own pixels.
 */
export function drawPainting(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  share: number,
  time: number,
  still: boolean,
): void {
  context.fillStyle = PAPER;
  context.fillRect(0, 0, width, height);
  const top = height * HORIZON;
  // A pale sun on the horizon and a thin wash of sea under it, there from the start.
  context.globalAlpha = 0.55;
  context.fillStyle = SUN;
  context.beginPath();
  context.arc(width / 2, top, width * 0.17, Math.PI, 0);
  context.fill();
  context.globalAlpha = 0.1;
  context.fillStyle = SEA;
  context.fillRect(0, top, width, height - top);
  context.globalAlpha = 1;
  const sway = still ? 0 : time / 2600;

  // Where a stroke's middle and half its width are, `depth` of the way from near (0) to far (1).
  const at = (place: number, depth: number) => {
    const near = 1 - depth;
    // Things shrink towards the horizon, and faster the further they are.
    const scale = 0.06 + 0.94 * near * near;
    const bend = Math.sin(depth * 5 + place * 1.3 + sway) * 0.035 * width * scale;
    return {
      y: height - (height - top) * (1 - near * near),
      x: width / 2 + (place - 2.5) * 0.19 * width * scale + bend,
      half: 0.078 * width * scale,
    };
  };

  STROKES.forEach((colours, index) => {
    const painted = strokeShare(share, index, STROKES.length);
    if (painted <= 0) return;
    const place = PLACE[index] ?? index;
    const steps = Math.max(1, Math.ceil(STEPS * painted));
    const edge = (side: -1 | 1, from: number, to: number) => {
      const way = to > from ? 1 : -1;
      for (let i = from; i !== to + way; i += way) {
        const p = at(place, (painted * i) / steps);
        context.lineTo(p.x + side * p.half, p.y);
      }
    };
    const tip = at(place, painted);
    const body = () => {
      context.beginPath();
      const start = at(place, 0);
      context.moveTo(start.x - start.half, start.y);
      edge(-1, 0, steps);
      // The brush's end is round.
      context.arc(tip.x, tip.y, tip.half, Math.PI, 0);
      edge(1, steps, 0);
      context.closePath();
    };
    body();
    context.fillStyle = colours.body;
    context.fill();
    // The far side in shadow and the near side catching the light, so the stroke has a shape.
    context.lineWidth = Math.max(1, width * 0.012);
    context.lineCap = 'round';
    context.strokeStyle = colours.shadow;
    context.beginPath();
    edge(1, 0, steps);
    context.stroke();
    context.strokeStyle = colours.glow;
    context.beginPath();
    edge(-1, 0, steps);
    context.stroke();
    // Wet paint where the brush is now.
    if (painted < 1) {
      context.fillStyle = colours.glow;
      context.beginPath();
      context.arc(tip.x, tip.y, tip.half * 0.9, 0, Math.PI * 2);
      context.fill();
    }
  });
}
