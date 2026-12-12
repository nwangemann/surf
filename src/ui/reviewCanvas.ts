/**
 * The picture on the creator's review screen (ADR 11): the ride seen from above over the whole
 * song. Song time runs from left to right; each instrument's ribbon lies where it lies across
 * the path, in its colour, over the song's loudness, with the sections tinted by how full they
 * are and a mark at each minute. It is drawn once: nothing in it moves.
 */
import { lengthLabel } from '../core/library.ts';
import { songPalette, toHex } from '../core/palette.ts';
import { STRIP_RATE, type ReviewStrip } from '../core/reviewStrip.ts';

/** The strip's length in CSS pixels for a second of song, before it is fitted. */
const PX_A_SECOND = 10;
/** The longest canvas side asked of a browser, in the canvas's own pixels. */
const LONGEST = 4096;

/** The strip's width in CSS pixels at a drawing `scale`: never narrower than `least`. */
export function stripWidth(durationSec: number, scale: number, least: number): number {
  return Math.max(least, Math.min(durationSec * PX_A_SECOND, Math.floor(LONGEST / scale)));
}

/**
 * Draws `strip` in the palette of base hue `hue`. `width` and `height` are the canvas's own
 * pixels and `scale` is how many of them make a CSS pixel.
 */
export function drawStrip(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  strip: ReviewStrip,
  hue: number,
): void {
  const palette = songPalette(hue);
  const ink = toHex(palette.ink);
  const x = (time: number) => (time / strip.durationSec) * width;
  // The path's middle is the strip's middle; a little room is left beyond the furthest edge.
  const y = (across: number) => height / 2 - (across / (strip.reach * 1.12)) * (height / 2);

  context.globalAlpha = 1;
  context.fillStyle = toHex(palette.paper);
  context.fillRect(0, 0, width, height);

  // The sections: the fuller, the deeper the tint.
  context.fillStyle = ink;
  for (const section of strip.sections) {
    context.globalAlpha = 0.03 + 0.15 * section.full;
    context.fillRect(x(section.t0), 0, x(section.t1) - x(section.t0), height);
  }

  // The song's loudness, as a pale shape about the middle.
  context.globalAlpha = 0.13;
  context.beginPath();
  context.moveTo(0, height / 2);
  const count = strip.loudness.length;
  const stride = Math.max(1, Math.floor(count / width));
  for (let i = 0; i < count; i += stride) {
    context.lineTo(x(i / STRIP_RATE), height / 2 - (strip.loudness[i] ?? 0) * height * 0.46);
  }
  for (let i = count - 1; i >= 0; i -= stride) {
    context.lineTo(x(i / STRIP_RATE), height / 2 + (strip.loudness[i] ?? 0) * height * 0.46);
  }
  context.closePath();
  context.fill();

  // The ribbons, each stretch a filled band with a darker far edge.
  context.lineWidth = Math.max(1, scale);
  context.lineJoin = 'round';
  for (const ribbon of strip.ribbons) {
    const tints = palette.roles[ribbon.role];
    for (const span of ribbon.spans) {
      const last = span.times.length - 1;
      context.beginPath();
      for (let i = 0; i <= last; i++) context.lineTo(x(span.times[i] ?? 0), y(span.high[i] ?? 0));
      for (let i = last; i >= 0; i--) context.lineTo(x(span.times[i] ?? 0), y(span.low[i] ?? 0));
      context.closePath();
      context.globalAlpha = 0.92;
      context.fillStyle = toHex(tints.body);
      context.fill();
      context.globalAlpha = 1;
      context.strokeStyle = toHex(tints.shadow);
      context.stroke();
    }
  }

  // A mark at each minute.
  context.fillStyle = ink;
  context.font = `${Math.round(10 * scale)}px system-ui, sans-serif`;
  context.textBaseline = 'top';
  for (let minute = 1; minute * 60 < strip.durationSec; minute++) {
    const at = Math.round(x(minute * 60));
    context.globalAlpha = 0.35;
    context.fillRect(at, 0, Math.max(1, scale), height);
    context.globalAlpha = 0.7;
    context.fillText(lengthLabel(minute * 60), at + 4 * scale, 3 * scale);
  }
  context.globalAlpha = 1;
}
