import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSound } from './engine.ts';

/** A response that streams `chunks`, saying `length` as its size when given. */
function streamed(chunks: readonly number[][], length?: number): Response {
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(new Uint8Array(chunk));
      controller.close();
    },
  });
  const headers = length === undefined ? {} : { 'Content-Length': String(length) };
  return new Response(body, { headers });
}

async function fetched(response: Response) {
  vi.stubGlobal('fetch', () => Promise.resolve(response));
  const shares: number[] = [];
  const bytes = new Uint8Array(await fetchSound('blob:song', (share) => shares.push(share)));
  return { bytes: [...bytes], shares };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('fetchSound', () => {
  it('reports the share fetched as the bytes arrive', async () => {
    const { bytes, shares } = await fetched(
      streamed(
        [
          [1, 2],
          [3, 4],
        ],
        4,
      ),
    );
    expect(bytes).toEqual([1, 2, 3, 4]);
    expect(shares).toEqual([0, 0.5, 1, 1]);
  });

  it('reports no share while the size is not known, and joins the bytes', async () => {
    const { bytes, shares } = await fetched(streamed([[1], [2, 3]]));
    expect(bytes).toEqual([1, 2, 3]);
    expect(shares.slice(0, -1).every(Number.isNaN)).toBe(true);
    expect(shares.at(-1)).toBe(1);
  });

  it('keeps every byte when more come than the size said', async () => {
    const { bytes } = await fetched(streamed([[1, 2], [3, 4], [5]], 3));
    expect(bytes).toEqual([1, 2, 3, 4, 5]);
  });

  it('gives back fewer bytes when fewer came', async () => {
    const { bytes } = await fetched(streamed([[1, 2]], 5));
    expect(bytes).toEqual([1, 2]);
  });

  it('refuses an answer that is not the song', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response('', { status: 404 })));
    await expect(fetchSound('blob:song')).rejects.toThrow('404');
  });
});
