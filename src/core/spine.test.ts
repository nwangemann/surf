import { describe, expect, it } from 'vitest';
import { buildSpine, createFrame, frameAt } from './spine';
import { SPINE_STEP } from './types';

describe('buildSpine', () => {
  it('heads along −z when it does not turn', () => {
    const path = buildSpine([0, 0, 0, 0, 0, 0]);
    expect(path.length).toBe(3 * SPINE_STEP);
    expect(Array.from(path.points.slice(-3))).toEqual([0, 0, -12]);
  });

  it('turns right for a positive yaw and climbs for a positive pitch', () => {
    const right = buildSpine([Math.PI / 2, 0]);
    expect(right.points[3]).toBeCloseTo(SPINE_STEP);
    expect(right.points[5]).toBeCloseTo(0);
    const up = buildSpine([0, Math.PI / 6]);
    expect(up.points[4]).toBeCloseTo(SPINE_STEP / 2);
  });

  it('keeps its points one step apart', () => {
    const turns = Array.from({ length: 40 }, (_, i) => 0.05 * Math.sin(i));
    const { points } = buildSpine(turns);
    for (let i = 3; i < points.length; i += 3) {
      const d = Math.hypot(
        points[i]! - points[i - 3]!,
        points[i + 1]! - points[i - 2]!,
        points[i + 2]! - points[i - 1]!,
      );
      expect(d).toBeCloseTo(SPINE_STEP, 4);
    }
  });
});

describe('frameAt', () => {
  const turns = Array.from({ length: 60 }, (_, i) => (i % 2 === 0 ? 0.04 : 0.01) * Math.sin(i / 5));
  const path = buildSpine(turns);
  const frame = createFrame();

  it('passes through the points', () => {
    frameAt(path, 5 * SPINE_STEP, frame);
    expect(frame.x).toBeCloseTo(path.points[15]!, 5);
    expect(frame.y).toBeCloseTo(path.points[16]!, 5);
    expect(frame.z).toBeCloseTo(path.points[17]!, 5);
  });

  it('moves and turns without a jump anywhere along the path', () => {
    const before = createFrame();
    frameAt(path, 0, before);
    for (let s = 0.05; s < path.length; s += 0.05) {
      frameAt(path, s, frame);
      expect(Math.hypot(frame.x - before.x, frame.y - before.y, frame.z - before.z)).toBeLessThan(
        0.051,
      );
      expect(Math.abs(frame.yaw - before.yaw)).toBeLessThan(0.002);
      expect(Math.abs(frame.pitch - before.pitch)).toBeLessThan(0.002);
      Object.assign(before, frame);
    }
  });

  it('gives unit vectors, with right level and square to forward', () => {
    for (const s of [0, 7.3, 51, 119.9]) {
      frameAt(path, s, frame);
      expect(Math.hypot(frame.fx, frame.fy, frame.fz)).toBeCloseTo(1);
      expect(Math.hypot(frame.rx, frame.rz)).toBeCloseTo(1);
      expect(frame.fx * frame.rx + frame.fz * frame.rz).toBeCloseTo(0);
    }
  });

  it('carries straight on past the ends', () => {
    const straight = buildSpine([0, 0, 0, 0]);
    frameAt(straight, -4, frame);
    expect(frame.z).toBeCloseTo(4);
    frameAt(straight, 20, frame);
    expect(frame.z).toBeCloseTo(-20);
  });
});
