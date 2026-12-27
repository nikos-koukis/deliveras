/** The part of a Colyseus room that is needed here. It calls back with the milliseconds to the server and back. */
interface Pingable {
  ping: (onAnswer: (ms: number) => void) => void;
}

/**
 * Measures how long the server takes to answer, with one question at a time. While an answer is overdue,
 * the delay is as long as it has been waiting: a line that hangs must not look like a good one.
 *
 * @example
 * const askDelay = createDelayMeter(room);
 * setInterval(() => console.log(askDelay()), 1000); // null, 45, 47…
 */
export function createDelayMeter(room: Pingable): () => number | null {
  let askedAt: number | null = null;
  let latest: number | null = null;
  return () => {
    const now = performance.now();
    if (askedAt !== null) return Math.max(latest ?? 0, Math.round(now - askedAt));
    askedAt = now;
    room.ping((ms) => {
      latest = ms;
      askedAt = null;
    });
    return latest;
  };
}
