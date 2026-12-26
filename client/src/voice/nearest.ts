import { MAX_VOICES } from '@deliveras/shared';

interface Spot {
  x: number;
  z: number;
}

/** Someone new has to be this much closer than a rider we already talk to. Otherwise two equals would take turns. */
const LOYALTY = 0.7;

/**
 * Picks the riders worth a connection: the nearest ones, however far away they are.
 *
 * @example
 * nearestRiders(live.others, live.me, new Set(['already-connected']))
 */
export function nearestRiders(
  riders: ReadonlyMap<string, Spot>,
  { x, z }: Spot,
  connected: { has: (id: string) => boolean },
): Set<string> {
  const ranked = Array.from(riders, ([id, spot]) => ({
    id,
    rank: Math.hypot(spot.x - x, spot.z - z) * (connected.has(id) ? LOYALTY : 1),
  }));
  ranked.sort((a, b) => a.rank - b.rank);
  return new Set(ranked.slice(0, MAX_VOICES).map(({ id }) => id));
}
