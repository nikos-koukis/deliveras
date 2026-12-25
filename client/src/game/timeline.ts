/** Something that was true at one moment, in milliseconds. */
export interface Timed {
  clock: number;
}

/** Drawing happens slightly in the past, which can reach back further than the last two messages. */
const KEPT_ENTRIES = 4;

/** Adds the newest entry and forgets the ones too old to be drawn. */
export const remember = <T extends Timed>(entries: readonly T[], entry: T): readonly T[] =>
  [...entries, entry].slice(-KEPT_ENTRIES);

/**
 * The entries before and after `time`, and how far between them it lies: 0 to 1, or up to
 * `maxShare` when the next message is late. Null while there is nothing to move between.
 */
export function spanAt<T extends Timed>(
  entries: readonly T[],
  time: number,
  maxShare = 1,
): { from: T; to: T; share: number } | null {
  if (entries.length < 2) return null;
  const next = entries.findIndex(({ clock }) => clock >= time);
  const index = next < 0 ? entries.length - 1 : Math.max(1, next);
  const [from, to] = [entries[index - 1]!, entries[index]!];
  const share = (time - from.clock) / Math.max(1, to.clock - from.clock);
  return { from, to, share: Math.max(0, Math.min(maxShare, share)) };
}
