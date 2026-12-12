import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHARGE_TIME, GRAB, RIDE_INTENT } from '../core/ride';
import { RIDE } from '../core/rideTuning';
import {
  CHARGE_FULL_MS,
  CARVE_CHARGE_MS,
  CHARGE_LIMIT_MS,
  FLICK_MS,
  attachRideInput,
  FLICK_PIXELS,
  carvedChargeFor,
  chargeFor,
  flickFor,
  flickPace,
  followCentre,
  grabWayFor,
} from './rideTouch';

describe('the grab the holding finger picks', () => {
  it('is the middle grab until the finger has moved', () => {
    expect(grabWayFor(0, 0)).toBe(GRAB.middle);
    expect(grabWayFor(10, -10)).toBe(GRAB.middle);
  });

  it('goes by the larger of across and up or down', () => {
    expect(grabWayFor(5, -30)).toBe(GRAB.nose);
    expect(grabWayFor(-5, 30)).toBe(GRAB.tail);
    expect(grabWayFor(-30, 20)).toBe(GRAB.left);
    expect(grabWayFor(30, -20)).toBe(GRAB.right);
  });
});

describe('the charge of a pop held still', () => {
  it('is nothing for a tap, then grows to full and holds', () => {
    expect(chargeFor(0)).toBe(0);
    expect(chargeFor(200)).toBe(0);
    expect(chargeFor(400)).toBeGreaterThan(0.3);
    expect(chargeFor(400)).toBeLessThan(0.7);
    expect(chargeFor(CHARGE_FULL_MS)).toBe(1);
    expect(chargeFor(CHARGE_LIMIT_MS)).toBe(1);
  });

  it('rises steadily', () => {
    let last = 0;
    for (let ms = 0; ms <= CHARGE_LIMIT_MS; ms += 10) {
      expect(chargeFor(ms)).toBeGreaterThanOrEqual(last);
      last = chargeFor(ms);
    }
  });

  it('pops nothing from a thumb resting longer than the limit', () => {
    expect(chargeFor(CHARGE_LIMIT_MS + 1)).toBe(-1);
    expect(chargeFor(5000)).toBe(-1);
  });
});

describe('a charge that is then carved (ADR 13)', () => {
  it('keeps the charge it had when the thumb began to move, from 0.6 s held', () => {
    expect(carvedChargeFor(CARVE_CHARGE_MS)).toBe(chargeFor(CARVE_CHARGE_MS));
    expect(carvedChargeFor(CARVE_CHARGE_MS)).toBeGreaterThan(0);
    expect(carvedChargeFor(CHARGE_FULL_MS)).toBe(1);
  });

  it('is nothing for a thumb that moved sooner (a carve or a flick), or after the limit', () => {
    expect(carvedChargeFor(CARVE_CHARGE_MS - 1)).toBe(-1);
    expect(carvedChargeFor(100)).toBe(-1);
    expect(carvedChargeFor(CHARGE_LIMIT_MS + 1)).toBe(-1);
  });
});

describe('a flick', () => {
  it('is a quick, long enough travel, and gives its direction from straight up', () => {
    expect(flickFor(0, -100, 120)).toBe(0);
    expect(flickFor(100, 0, 120)).toBeCloseTo(0.25);
    expect(flickFor(-100, 0, 120)).toBeCloseTo(-0.25);
    expect(flickFor(80, -80, 120)).toBeCloseTo(0.125);
  });

  it('is not a carve: too short, too slow or held too long', () => {
    expect(flickFor(FLICK_PIXELS - 1, 0, 60)).toBeNull();
    expect(flickFor(60, 0, 250)).toBeNull();
    expect(flickFor(200, 0, FLICK_MS + 1)).toBeNull();
  });

  it('does not point down, past a little below across', () => {
    expect(flickFor(0, 100, 120)).toBeNull();
    expect(flickFor(100, 100, 120)).toBeNull();
    expect(flickFor(100, 20, 120)).not.toBeNull();
  });

  it('has a pace: its length over its time, so a quicker flick turns faster', () => {
    expect(flickPace(0, -100, 100)).toBeCloseTo(1);
    expect(flickPace(60, -80, 50)).toBeCloseTo(2);
    expect(flickPace(100, 0, 0)).toBe(100);
  });
});

describe("the carve's centre (ADR 22)", () => {
  it('stays where the thumb came down while the thumb is within a full carve', () => {
    expect(followCentre(0, 30, 50)).toBe(0);
    expect(followCentre(0, -50, 50)).toBe(0);
  });

  it('is dragged along past a full carve, so turning back lessens the carve at once', () => {
    let centre = 0;
    for (const travel of [20, 60, 120, 160]) centre = followCentre(centre, travel, 50);
    expect(centre).toBe(110);
    // A step back of 10 px is a carve of 0.8 at once, not after 110 px of travel.
    expect((150 - followCentre(centre, 150, 50)) / 50).toBe(0.8);
    // A full carve the other way is at most twice a full carve's travel from anywhere.
    expect(160 - 100 - followCentre(centre, 60, 50)).toBe(-50);
  });
});

/** A stand-in for a page's element, enough for `attachRideInput` outside a browser. */
const node = () => ({ className: '', setAttribute() {}, append() {}, remove() {} });

/** A stand-in element and page, enough for `attachRideInput` outside a browser. */
function setUp(airborne: boolean) {
  const listeners = new Map<string, (event: unknown) => void>();
  vi.stubGlobal('document', { createElement: node });
  vi.stubGlobal('window', { addEventListener() {}, removeEventListener() {} });
  const element = {
    clientWidth: 390,
    clientHeight: 844,
    parentElement: node(),
    setPointerCapture() {},
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
    removeEventListener() {},
  } as unknown as HTMLElement;
  const sent: [number, number, number][] = [];
  const stop = attachRideInput(element, {
    intent: (kind, at, x = 0) => sent.push([kind, at, x]),
    airborne: () => airborne,
    tuning: () => RIDE,
  });
  const send = (type: string, at: number, x = 100, y = 400) =>
    listeners.get(type)?.({
      pointerId: 1,
      timeStamp: at,
      clientX: x,
      clientY: y,
      preventDefault() {},
    });
  return { sent, send, stop };
}

describe('a thumb held still in the air (ADR 20, amendment)', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('steadies once it has outlasted a tap, and pops nothing when lifted', () => {
    vi.useFakeTimers();
    const { sent, send, stop } = setUp(true);
    send('pointerdown', 1000);
    vi.advanceTimersByTime(CHARGE_TIME.tap * 1000 + 1);
    expect(sent).toContainEqual([RIDE_INTENT.steady, 1000 + CHARGE_TIME.tap * 1000, 1]);
    send('pointerup', 1600);
    expect(sent.some(([kind]) => kind === RIDE_INTENT.popDown)).toBe(false);
    expect(sent.at(-1)?.[0]).toBe(RIDE_INTENT.release);
    stop();
  });

  it('does not steady a quick touch, a moving thumb, or one put down on the surface', () => {
    vi.useFakeTimers();
    const air = setUp(true);
    air.send('pointerdown', 1000);
    air.send('pointerup', 1100);
    air.send('pointerdown', 2000);
    air.send('pointermove', 2050, 160, 400);
    vi.advanceTimersByTime(1000);
    expect(air.sent.some(([kind]) => kind === RIDE_INTENT.steady)).toBe(false);
    air.stop();
    const surface = setUp(false);
    surface.send('pointerdown', 1000);
    vi.advanceTimersByTime(1000);
    expect(surface.sent.some(([kind]) => kind === RIDE_INTENT.steady)).toBe(false);
    surface.stop();
  });
});
