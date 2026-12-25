import type { Point, WorldData } from '@deliveras/shared';
import type { AddressBook } from './address-book.ts';

/** What a city source (fallback or OSM) provides; `finish-world.ts` adds the rest. */
export interface CityPlan extends Pick<
  WorldData,
  | 'source'
  | 'bounds'
  | 'streets'
  | 'byways'
  | 'trails'
  | 'rails'
  | 'yards'
  | 'greens'
  | 'land'
  | 'outskirts'
  | 'intersections'
  | 'buildings'
  | 'solids'
  | 'squares'
  | 'landmarks'
  | 'spawns'
> {
  /** Yards that get painted bays and parked cars. */
  carParks: Point[][];
  addresses: AddressBook;
  /** Trees that are on the map. Streets without any get planted ones. */
  trees: Point[];
  /** Mapped traffic-light positions; junctions near them get signals. */
  lights: Point[];
}
