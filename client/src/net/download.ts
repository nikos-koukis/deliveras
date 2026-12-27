/** Seconds in which nothing at all arrives. By then the line is dead, not slow. */
const MAX_SILENT_SECONDS = 10;
/** Milliseconds to wait before each new attempt. */
const PAUSES = [1_000, 2_000, 4_000] as const;

/**
 * Pieces that arrived, of all downloads together. On a slow line one file can wait a long time for
 * its turn, and that is no reason to start it again as long as the others move.
 */
let arrivals = 0;

async function attempt(url: string, cache: RequestCache): Promise<Blob> {
  const abort = new AbortController();
  let [seen, silentSeconds] = [arrivals, 0];
  // Counts ticks instead of reading a clock, so that a phone that slept or a page that froze is not taken for silence.
  const watch = setInterval(() => {
    silentSeconds = arrivals === seen ? silentSeconds + 1 : 0;
    seen = arrivals;
    if (silentSeconds >= MAX_SILENT_SECONDS) abort.abort();
  }, 1_000);
  try {
    const response = await fetch(url, { cache, signal: abort.signal });
    if (!response.ok || !response.body) throw new Error(`Could not load ${url}: ${response.status}`);
    const pieces: Uint8Array<ArrayBuffer>[] = [];
    const reader = response.body.getReader();
    for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
      arrivals += 1;
      pieces.push(piece.value);
    }
    return new Blob(pieces, { type: response.headers.get('Content-Type') ?? '' });
  } finally {
    clearInterval(watch);
  }
}

/**
 * Downloads a file, and starts again by itself when that fails or gets stuck. Gives up after a few attempts.
 *
 * @example
 * const photo = await download('/assets/asphalt.jpg');
 */
export async function download(url: string): Promise<Blob> {
  let cache: RequestCache = 'default';
  for (const pause of PAUSES) {
    try {
      return await attempt(url, cache);
    } catch {
      await new Promise((resume) => setTimeout(resume, pause));
      // Browsers keep bad answers too, and would give the same one again.
      cache = 'reload';
    }
  }
  return attempt(url, cache);
}
