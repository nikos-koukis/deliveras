/** A whole day passes in 24 real minutes: one minute per hour. */
export const DAY_LENGTH_MS = 24 * 60_000;

/** Hour of the day (0 to 24) at a server time. Everyone in the city sees the same sky. */
export function hourAt(clockMs: number): number {
  return ((((clockMs % DAY_LENGTH_MS) + DAY_LENGTH_MS) % DAY_LENGTH_MS) / DAY_LENGTH_MS) * 24;
}
