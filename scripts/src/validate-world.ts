import { ZONE_INTERACT_RADIUS, type POI, type Point, type WorldData } from '@deliveras/shared';
import { distanceToRing, isInsideRing } from './planar.ts';

/** Riders are about this wide; a zone or spawn needs at least this much room. */
const RIDER_CLEARANCE = 0.9;

/** Riders have no map: every crossing needs its names this close by. */
const SIGN_REACH = 22;

/**
 * Checks everything that would make the game unwinnable: unreachable zones, blocked
 * spawns, POIs without an anchor, traffic lights nobody can see. Returns readable problems instead of throwing.
 */
export function validateWorld(world: WorldData, pois: readonly POI[]): string[] {
  const problems: string[] = [];
  const { minX, maxX, minZ, maxZ } = world.bounds;
  const checkFree = (name: string, at: Point): void => {
    if (at[0] < minX || at[0] > maxX || at[1] < minZ || at[1] > maxZ) problems.push(`${name} is outside the bounds`);
    if (!world.land.some((ring) => isInsideRing(at, ring))) problems.push(`${name} is in the sea`);
    if (world.solids.some((ring) => isInsideRing(at, ring) || distanceToRing(at, ring) < RIDER_CLEARANCE)) {
      problems.push(`${name} is blocked by a building`);
    }
    if (world.cars.some((car) => Math.hypot(car.at[0] - at[0], car.at[1] - at[1]) < ZONE_INTERACT_RADIUS / 2)) {
      problems.push(`${name} is blocked by a parked car`);
    }
  };

  for (const poi of pois) {
    const anchor = world.anchors[poi.id];
    if (!anchor) problems.push(`POI "${poi.id}" has no anchor`);
    else checkFree(`Zone of "${poi.id}"`, anchor.zone);
  }
  const nameOf = (street: number): string => world.streets[street]!.sign;
  for (const { at, arms } of world.intersections) {
    const near = world.streetSigns.filter((sign) => Math.hypot(sign.at[0] - at[0], sign.at[1] - at[1]) < SIGN_REACH);
    const shown = new Set(near.flatMap(({ blades }) => blades.map(({ street }) => nameOf(street))));
    const missing = [...new Set(arms.map(({ street }) => nameOf(street)))].filter((name) => !shown.has(name));
    if (missing.length > 0) problems.push(`The crossing at ${at.join()} has no street sign for ${missing.join(', ')}`);
  }
  if (world.spawns.length === 0) problems.push('There are no spawn points');
  for (const [index, spawn] of world.spawns.entries()) checkFree(`Spawn ${index}`, spawn.at);
  for (const { at, junction } of world.signals) {
    if (world.solids.some((ring) => isInsideRing(at, ring))) {
      problems.push(`A traffic light of junction ${junction} is inside a building`);
    }
  }
  return problems;
}
