/**
 * A recording's file turned into samples for the creator's worker (ADR 11). The browser decodes
 * it straight to the rate the analysis works at, so the page and the worker hold half the
 * samples of a 44.1 kHz file or less, and the analysis has no bringing down of its own to do.
 */
import type { MixAudio } from '../analysis/spectral.ts';

/**
 * Samples a second handed to the analysis: what its own steps bring a 44.1 kHz recording down
 * to at most (the layers; the rest work at half of it).
 */
export const DECODE_RATE = 22050;

/**
 * Decodes whatever the browser can (`decodeAudioData`), in one or two channels. Rejects when
 * the bytes are not sound it knows. The samples are the caller's own: they can be handed over
 * to the worker.
 */
export async function decodeForAnalysis(bytes: ArrayBuffer): Promise<MixAudio> {
  const context = new OfflineAudioContext(1, 1, DECODE_RATE);
  const audio = await context.decodeAudioData(bytes);
  // Copies, so that the decoder's own buffer can be let go of.
  const left = audio.getChannelData(0).slice();
  return audio.numberOfChannels > 1
    ? { left, right: audio.getChannelData(1).slice(), sampleRate: audio.sampleRate }
    : { left, sampleRate: audio.sampleRate };
}
