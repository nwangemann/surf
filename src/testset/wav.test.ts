import { describe, expect, it } from 'vitest';
import { decodeWav, encodeWav } from './wav';

describe('WAV', () => {
  it('round-trips mono 16-bit samples', () => {
    const samples = Float32Array.from([0, 0.5, -0.5, 0.999, -1, 0.25]);
    const decoded = decodeWav(encodeWav(samples, 22050));
    expect(decoded.sampleRate).toBe(22050);
    expect(decoded.channels).toHaveLength(1);
    decoded.channels[0]?.forEach((s, i) => expect(s).toBeCloseTo(samples[i] ?? 0, 4));
  });

  it('clamps samples outside −1…1', () => {
    const decoded = decodeWav(encodeWav(Float32Array.from([2, -2]), 8000));
    expect(decoded.channels[0]?.[0]).toBeCloseTo(1, 4);
    expect(decoded.channels[0]?.[1]).toBeCloseTo(-1, 4);
  });

  it('reads an "extensible" header by the format it names', () => {
    const plain = encodeWav(Float32Array.from([0.5, -0.25]), 8000);
    // The same file with its 16-byte format chunk grown to the 40 bytes of the extensible form.
    const grown = new Uint8Array(plain.length + 24);
    grown.set(plain.subarray(0, 36));
    grown.set(plain.subarray(36), 60);
    const view = new DataView(grown.buffer);
    view.setUint32(16, 40, true);
    view.setUint16(20, 0xfffe, true);
    view.setUint16(36, 22, true);
    view.setUint16(44, 1, true);
    const decoded = decodeWav(grown);
    expect(decoded.sampleRate).toBe(8000);
    expect(decoded.channels[0]?.[0]).toBeCloseTo(0.5, 4);
    expect(decoded.channels[0]?.[1]).toBeCloseTo(-0.25, 4);
  });

  it('rejects files that are not WAV', () => {
    expect(() => decodeWav(new Uint8Array(20))).toThrow(RangeError);
  });
});
