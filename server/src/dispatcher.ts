import { manhattanDistance, ORDER_TUNING } from '@deliveras/shared';
import type { City } from './city.ts';

/** One shop → house job. */
export interface Ride {
  shopId: string;
  houseId: string;
  metres: number;
}

/** Hands out jobs; `random` is injected so tests are deterministic. */
export type Dispatcher = () => Ride;

export function createDispatcher(city: City, random: () => number = Math.random): Dispatcher {
  const { zones, houses, shops } = city;
  // 8 shops × 24 houses: small enough to list every valid pair once, up front.
  const ridesByShop = shops
    .map(({ id: shopId }) =>
      houses
        .map(({ id: houseId }) => ({
          shopId,
          houseId,
          metres: manhattanDistance(zones.get(shopId)!, zones.get(houseId)!),
        }))
        .filter((ride) => ride.metres >= ORDER_TUNING.minRideMetres),
    )
    .filter((rides) => rides.length > 0);
  if (ridesByShop.length === 0) throw new Error('No shop has a house far enough away to deliver to');

  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)]!;
  return () => pick(pick(ridesByShop));
}
