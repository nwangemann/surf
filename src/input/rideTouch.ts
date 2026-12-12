/**
 * Touch and keys to the ride's intents (ADR 13, ADR 16). One thumb: drag sideways to carve,
 * relative to a centre that starts where the thumb came down and follows it past a full carve;
 * the same drag in the air spins the rider and steers them softly (ADR 22), and a drag up or down
 * flips them. A quick touch pops, in the air too (a double, a triple), as does any
 * second finger (hold it to float and grab: moving it picks the grab, ADR 17); a flick downward
 * dives. On the surface a thumb held still charges the pop, and letting it go pops higher the
 * longer it was held, while a bar at the top right fills (ADR 13, the charged pop). A quick flick on the
 * surface, let go as it moves, pops the rider the flick's way with a trick its shape picks (ADR 13,
 * the flick), wherever the thumb came down. A thumb put down in the air and held still past a tap
 * steadies the rider in free rotation (ADR 20, amendment). The keys are for
 * riding at a desk: Space held on the surface charges the same way, and arrows pressed while Space
 * is held in the air pick the grab. The ride knows none of this: it only sees intents, each with
 * the time of the event that caused it.
 */
import { CHARGE_TIME, GRAB, RIDE_INTENT, type GrabWay, type RideIntentKind } from '../core/ride.ts';
import type { RideTuning } from '../core/rideTuning.ts';

export interface RideIntentSink {
  intent(kind: RideIntentKind, timeStampMs: number, x?: number): void;
  /** Whether the rider is clear of the surface: a drag spins them then. */
  airborne(): boolean;
  tuning(): RideTuning;
}

/** A touch shorter than this, in milliseconds, that barely moved is a tap. */
const TAP_MS = CHARGE_TIME.tap * 1000;
const TAP_SLOP = 10;
/** A dive is this many pixels downward within this many milliseconds, mostly straight down. */
const DIVE_PIXELS = 56;
const DIVE_MS = 160;
/** The holding finger picks a grab once it has moved this many pixels from where it came down. */
const GRAB_PIXELS = 18;
/**
 * A charge is full after this many milliseconds held, and a hold longer than `CHARGE_LIMIT_MS` is
 * a thumb resting, which pops nothing when it lifts.
 */
export const CHARGE_FULL_MS = CHARGE_TIME.full * 1000;
export const CHARGE_LIMIT_MS = CHARGE_TIME.limit * 1000;

/**
 * How far a pop held `heldMs` milliseconds is charged, 0 to 1: 0 for a tap, rising from the end of
 * a tap to 1 at `CHARGE_FULL_MS`. −1 past `CHARGE_LIMIT_MS`: no pop.
 */
export function chargeFor(heldMs: number): number {
  if (heldMs > CHARGE_LIMIT_MS) return -1;
  if (heldMs <= TAP_MS) return 0;
  return Math.min(1, (heldMs - TAP_MS) / (CHARGE_FULL_MS - TAP_MS));
}

/**
 * A thumb that charged this many milliseconds before it moved pops at that charge when lifted
 * (ADR 13). −1: it moved too soon, or after the limit, and pops nothing (a flick is its own pop).
 */
export const CARVE_CHARGE_MS = 600;
export function carvedChargeFor(heldMs: number): number {
  return heldMs < CARVE_CHARGE_MS ? -1 : chargeFor(heldMs);
}

/**
 * A flick: a touch that travelled at least `FLICK_PIXELS`, at an average
 * of at least `FLICK_SPEED` pixels a millisecond, and lifted within `FLICK_MS` of coming down. A
 * carve is slower, or held longer.
 */
export const FLICK_MS = 300;
export const FLICK_PIXELS = 48;
export const FLICK_SPEED = 0.4;
/** A flick may point down to this many turns past across (18°); further down it is not one. */
const FLICK_BELOW = 0.05;

/**
 * The direction of a flick that travelled `dx`, `dy` pixels (screen axes, down positive) in
 * `heldMs` milliseconds, in turns clockwise from straight up, −0.5 to 0.5; or `null` when it is not
 * a flick (too short, too slow, too long held, or pointing down).
 */
export function flickFor(dx: number, dy: number, heldMs: number): number | null {
  const travel = Math.hypot(dx, dy);
  if (heldMs > FLICK_MS || travel < FLICK_PIXELS) return null;
  if (travel / Math.max(1, heldMs) < FLICK_SPEED) return null;
  const direction = Math.atan2(dx, -dy) / (2 * Math.PI);
  return Math.abs(direction) > 0.25 + FLICK_BELOW ? null : direction;
}

/**
 * The carve's centre, `travel` pixels from where the thumb came down, after a move to `travel`
 * (ADR 22): it stays put while the thumb is within `full` pixels of it, and is dragged along by a
 * thumb that goes further, so turning back lessens the carve at once.
 */
export function followCentre(centre: number, travel: number, full: number): number {
  if (travel - centre > full) return travel - full;
  if (travel - centre < -full) return travel + full;
  return centre;
}

/** A flick's speed, pixels a millisecond: how fast free rotation turns (ADR 20). */
export function flickPace(dx: number, dy: number, heldMs: number): number {
  return Math.hypot(dx, dy) / Math.max(1, heldMs);
}

/**
 * The bar for a charging thumb: it shows at the top right under the pause button once a touch has
 * outlasted a tap, fills by a full charge and fades when the hold has gone on too long. Its timing
 * is all in the style sheet (`.charge`), started from the moment the thumb came down.
 */
function createChargeBar(parent: HTMLElement | null) {
  const bar = document.createElement('div');
  bar.className = 'charge';
  bar.setAttribute('aria-hidden', 'true');
  const fill = document.createElement('div');
  fill.className = 'fill';
  bar.append(fill);
  return {
    show() {
      if (!parent) return;
      // Taken out and put back so its animation starts again from the thumb coming down.
      bar.remove();
      parent.append(bar);
    },
    hide() {
      bar.remove();
    },
  };
}

/** The grab for a finger moved `dx`, `dy` pixels: the larger of across and up or down (ADR 17). */
export function grabWayFor(dx: number, dy: number): GrabWay {
  if (Math.hypot(dx, dy) < GRAB_PIXELS) return GRAB.middle;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? GRAB.left : GRAB.right;
  return dy < 0 ? GRAB.nose : GRAB.tail;
}

/** The grab an arrow key picks while Space is held, or −1 for another key. */
const GRAB_KEYS: Readonly<Record<string, GrabWay>> = {
  ArrowUp: GRAB.nose,
  ArrowDown: GRAB.tail,
  ArrowLeft: GRAB.left,
  ArrowRight: GRAB.right,
};

/** Listens on `element` (and for keys, on the window). Returns the function that stops it. */
export function attachRideInput(element: HTMLElement, sink: RideIntentSink): () => void {
  let steering = -1;
  let popping = -1;
  let downX = 0;
  let downY = 0;
  let downAt = 0;
  let moved = false;
  /** The charge the thumb had when it began to move, or −1 (it pops that when lifted). */
  let carved = -1;
  /** The carve's centre, in pixels across from where the thumb came down (ADR 22). */
  let centre = 0;
  let anchorX = 0;
  let anchorY = 0;
  let anchorAt = 0;
  let dived = false;
  /** Downward travel taken by dives, so that a dive's flick does not stay in the flip. */
  let diveCut = 0;
  let left = false;
  let right = false;
  /** Turns of spin and flip asked for by keys since the last release. */
  let keySpin = 0;
  let keyFlip = 0;
  /** Where the holding finger came down, and the grab it has picked. */
  let popX = 0;
  let popY = 0;
  let popWay: GrabWay = GRAB.middle;
  /** Whether Space is down, and the arrows pressed under it, which picked a grab. */
  let space = false;
  const grabKeys = new Set<string>();
  /** Whether the thumb came down on the surface, so that holding it still charges a pop. */
  let charging = false;
  /** When Space went down on the surface, to charge a pop; −1 when it did not. */
  let spaceAt = -1;
  /** The timer that starts a steadying once a still thumb in the air has outlasted a tap. */
  let steadyTimer: ReturnType<typeof setTimeout> | undefined;
  const stopSteadyTimer = () => {
    if (steadyTimer !== undefined) clearTimeout(steadyTimer);
    steadyTimer = undefined;
  };
  // Drawn beside the element (a canvas holds no children), over it.
  const bar = createChargeBar(element.parentElement);

  const down = (event: PointerEvent) => {
    event.preventDefault();
    if (steering < 0) {
      steering = event.pointerId;
      element.setPointerCapture(event.pointerId);
      downX = anchorX = event.clientX;
      downY = anchorY = event.clientY;
      downAt = anchorAt = event.timeStamp;
      moved = false;
      carved = -1;
      dived = false;
      diveCut = 0;
      centre = 0;
      charging = !sink.airborne();
      if (charging) {
        bar.show();
        // The ride is told, so the figure crouches as the pop charges (ADR 13).
        sink.intent(RIDE_INTENT.charge, event.timeStamp, 1);
      } else {
        // Put down in the air: held still past a tap, it steadies the rider (ADR 20, amendment).
        stopSteadyTimer();
        const id = event.pointerId;
        const at = event.timeStamp + TAP_MS;
        steadyTimer = setTimeout(() => {
          steadyTimer = undefined;
          if (steering === id && !moved && sink.airborne()) {
            sink.intent(RIDE_INTENT.steady, at, 1);
          }
        }, TAP_MS);
      }
    } else if (popping < 0) {
      popping = event.pointerId;
      element.setPointerCapture(event.pointerId);
      popX = event.clientX;
      popY = event.clientY;
      popWay = GRAB.middle;
      sink.intent(RIDE_INTENT.popDown, event.timeStamp);
    }
  };

  const move = (event: PointerEvent) => {
    if (event.pointerId === popping) {
      const way = grabWayFor(event.clientX - popX, event.clientY - popY);
      if (way !== GRAB.middle && way !== popWay) {
        popWay = way;
        sink.intent(RIDE_INTENT.grab, event.timeStamp, way);
      }
      return;
    }
    if (event.pointerId !== steering) return;
    const dx = event.clientX - downX;
    if (!moved && Math.hypot(dx, event.clientY - downY) > TAP_SLOP) {
      moved = true;
      stopSteadyTimer();
      carved = charging ? carvedChargeFor(event.timeStamp - downAt) : -1;
      bar.hide();
      if (charging) sink.intent(RIDE_INTENT.charge, event.timeStamp, 0);
    }
    if (moved) {
      const tuning = sink.tuning();
      const width = Math.max(1, element.clientWidth);
      // The ride turns the rider by the change in this while they are in the air, and only
      // follows it otherwise, so it is sent all the time.
      sink.intent(RIDE_INTENT.spin, event.timeStamp, dx / (width * tuning.spinDrag));
      const height = Math.max(1, element.clientHeight);
      const dy = event.clientY - downY - diveCut;
      sink.intent(RIDE_INTENT.flip, event.timeStamp, -dy / (height * tuning.flipDrag));
      // The carve goes on in the air too, where the ride steers by its change (ADR 22).
      const full = width * tuning.carveDrag;
      centre = followCentre(centre, dx, full);
      sink.intent(RIDE_INTENT.carve, event.timeStamp, (dx - centre) / full);
    }
    if (event.timeStamp - anchorAt > DIVE_MS) {
      anchorX = event.clientX;
      anchorY = event.clientY;
      anchorAt = event.timeStamp;
      dived = false;
    }
    const fall = event.clientY - anchorY;
    if (!dived && fall > DIVE_PIXELS && fall > 1.5 * Math.abs(event.clientX - anchorX)) {
      dived = true;
      diveCut += fall;
      sink.intent(RIDE_INTENT.dive, event.timeStamp);
      if (moved) {
        const height = Math.max(1, element.clientHeight);
        const dy = event.clientY - downY - diveCut;
        sink.intent(RIDE_INTENT.flip, event.timeStamp, -dy / (height * sink.tuning().flipDrag));
      }
    }
  };

  const up = (event: PointerEvent) => {
    if (event.pointerId === steering) {
      steering = -1;
      stopSteadyTimer();
      bar.hide();
      const held = event.timeStamp - downAt;
      // A tap pops; a thumb that came down on the surface and stayed still pops charged.
      // One that charged and then carved pops at the charge it had when it began to move.
      const charge = moved
        ? dived
          ? -1
          : carved
        : held < TAP_MS
          ? 0
          : charging
            ? chargeFor(held)
            : -1;
      // One that was flicked pops the flick's way: from the surface, wherever the thumb came
      // down (a thumb put down in the air and flicked after landing jumps too), or, in free
      // rotation (ADR 20), in the air, where the ride decides what it does.
      const fx = event.clientX - downX;
      const fy = event.clientY - downY;
      const flick = moved && !dived ? flickFor(fx, fy, held) : null;
      if (charge >= 0) {
        sink.intent(RIDE_INTENT.popDown, event.timeStamp, charge);
        sink.intent(RIDE_INTENT.popUp, event.timeStamp + 30);
      } else if (flick !== null) {
        sink.intent(RIDE_INTENT.flickPace, event.timeStamp, flickPace(fx, fy, held));
        sink.intent(RIDE_INTENT.flick, event.timeStamp, flick);
      }
      sink.intent(RIDE_INTENT.release, event.timeStamp);
    } else if (event.pointerId === popping) {
      popping = -1;
      sink.intent(RIDE_INTENT.popUp, event.timeStamp);
    }
  };

  const key = (event: KeyboardEvent) => {
    const pressed = event.type === 'keydown';
    if (event.repeat) return;
    // Under a held Space the arrows pick the grab, and their release does nothing.
    const way = GRAB_KEYS[event.code];
    if (way !== undefined && ((pressed && space) || (!pressed && grabKeys.delete(event.code)))) {
      if (pressed) {
        grabKeys.add(event.code);
        sink.intent(RIDE_INTENT.grab, event.timeStamp, way);
      }
      event.preventDefault();
      return;
    }
    switch (event.code) {
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (event.code === 'ArrowLeft') left = pressed;
        else right = pressed;
        // A held arrow is a full carve that way; with neither held the rider glides.
        if (left === right) {
          sink.intent(RIDE_INTENT.release, event.timeStamp);
          keySpin = keyFlip = 0;
        } else sink.intent(RIDE_INTENT.carve, event.timeStamp, left ? -1 : 1);
        break;
      }
      // In the air: A and D spin half a turn, W and S flip back and forwards a whole one.
      case 'KeyA':
      case 'KeyD':
        if (pressed) {
          keySpin += event.code === 'KeyA' ? -0.5 : 0.5;
          sink.intent(RIDE_INTENT.spin, event.timeStamp, keySpin);
        }
        break;
      case 'KeyW':
      case 'KeyS':
        if (pressed) {
          keyFlip += event.code === 'KeyW' ? 1 : -1;
          sink.intent(RIDE_INTENT.flip, event.timeStamp, keyFlip);
        }
        break;
      case 'Space':
        space = pressed;
        // On the surface Space charges and pops when let go; in the air it pops and floats.
        if (pressed && !sink.airborne()) {
          spaceAt = event.timeStamp;
          sink.intent(RIDE_INTENT.charge, event.timeStamp, 1);
        } else if (pressed) sink.intent(RIDE_INTENT.popDown, event.timeStamp);
        else if (spaceAt >= 0) {
          const charge = chargeFor(event.timeStamp - spaceAt);
          spaceAt = -1;
          if (charge >= 0) {
            sink.intent(RIDE_INTENT.popDown, event.timeStamp, charge);
            sink.intent(RIDE_INTENT.popUp, event.timeStamp + 30);
          }
        } else sink.intent(RIDE_INTENT.popUp, event.timeStamp);
        break;
      case 'ArrowUp':
        sink.intent(pressed ? RIDE_INTENT.popDown : RIDE_INTENT.popUp, event.timeStamp);
        break;
      case 'ArrowDown':
        if (pressed) sink.intent(RIDE_INTENT.dive, event.timeStamp);
        break;
      // F held steadies the rider in the air, as a still thumb does (ADR 20, amendment).
      case 'KeyF':
        sink.intent(RIDE_INTENT.steady, event.timeStamp, pressed ? 1 : 0);
        break;
      default:
        return;
    }
    event.preventDefault();
  };

  element.addEventListener('pointerdown', down);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', up);
  window.addEventListener('keydown', key);
  window.addEventListener('keyup', key);
  return () => {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', up);
    window.removeEventListener('keydown', key);
    window.removeEventListener('keyup', key);
    stopSteadyTimer();
    bar.hide();
  };
}
