import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { download } from './download.ts';

type Send = (piece: string) => void;

/** A file that arrives piece by piece, and that breaks off when the page gives up on it. */
function slowFile(signal: AbortSignal, onOpen: (send: Send, end: () => void) => void): Response {
  const body = new ReadableStream<Uint8Array>({
    start(stream) {
      signal.addEventListener('abort', () => stream.error(signal.reason));
      onOpen(
        (piece) => stream.enqueue(new TextEncoder().encode(piece)),
        () => stream.close(),
      );
    },
  });
  return new Response(body, { headers: { 'Content-Type': 'image/webp' } });
}

describe('downloading a file', () => {
  const asked: string[] = [];
  const caches: RequestCache[] = [];
  /** One answer for each time that `fetch` is called. */
  const answerWith = (...answers: ((signal: AbortSignal) => Response | Promise<Response>)[]): void => {
    vi.stubGlobal('fetch', async (url: string, { cache, signal }: { cache: RequestCache; signal: AbortSignal }) => {
      asked.push(url);
      caches.push(cache);
      return (answers.length > 1 ? answers.shift()! : answers[0]!)(signal);
    });
  };
  const file = (): Response => new Response('photo', { headers: { 'Content-Type': 'image/webp' } });
  const offline = (): Promise<Response> => Promise.reject(new TypeError('Failed to fetch'));

  beforeEach(() => {
    asked.length = 0;
    caches.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hands over the whole file and what kind it is', async () => {
    answerWith((signal) =>
      slowFile(signal, (send, end) => {
        send('pho');
        send('to');
        end();
      }),
    );
    const photo = await download('/a.webp');
    expect(await photo.text()).toBe('photo');
    expect(photo.type).toBe('image/webp');
    expect(asked).toEqual(['/a.webp']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    ['there is no connection for a moment', offline],
    ['the host stumbles', () => new Response('Bad Gateway', { status: 502 })],
  ])('asks again when %s', async (_, problem) => {
    answerWith(problem, file);
    const photo = download('/a.webp');
    await vi.advanceTimersByTimeAsync(999);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await (await photo).text()).toBe('photo');
    expect(asked).toHaveLength(2);
  });

  it('starts again when the file stops halfway, without mixing the two halves', async () => {
    answerWith((signal) => slowFile(signal, (send) => send('pho')), file);
    const photo = download('/a.webp');
    await vi.advanceTimersByTimeAsync(9_000);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await (await photo).text()).toBe('photo');
    expect(asked).toHaveLength(2);
  });

  it('starts again when the host never answers at all', async () => {
    answerWith(
      (signal) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(signal.reason));
        }),
      file,
    );
    const photo = download('/a.webp');
    await vi.advanceTimersByTimeAsync(12_000);
    expect(await (await photo).text()).toBe('photo');
  });

  it('leaves a file alone that waits for its turn on a slow line', async () => {
    let send: Send | undefined;
    let endFirst: (() => void) | undefined;
    let endSecond: (() => void) | undefined;
    answerWith(
      (signal) =>
        slowFile(signal, (sendFirst, end) => {
          send = sendFirst;
          endFirst = end;
        }),
      (signal) =>
        slowFile(signal, (_, end) => {
          endSecond = end;
        }),
    );
    const both = Promise.all([download('/first.webp'), download('/second.webp')]);
    for (let second = 0; second < 30; second += 1) {
      await vi.advanceTimersByTimeAsync(1_000);
      send!('.');
    }
    endFirst!();
    endSecond!();
    expect(await (await both)[0].text()).toBe('.'.repeat(30));
    expect(asked).toEqual(['/first.webp', '/second.webp']);
  });

  it('takes what the browser kept only the first time, because that may be the bad answer', async () => {
    answerWith(() => new Response('Not Found', { status: 404 }), offline, file);
    const photo = download('/a.webp');
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await (await photo).text()).toBe('photo');
    expect(caches).toEqual(['default', 'reload', 'reload']);
  });

  it('gives up after four attempts and says why', async () => {
    answerWith(offline);
    const photo = expect(download('/a.webp')).rejects.toThrow('Failed to fetch');
    await vi.advanceTimersByTimeAsync(7_000);
    await photo;
    expect(asked).toHaveLength(4);
    expect(vi.getTimerCount()).toBe(0);
  });
});
