import {
  Side,
  SIDEWALK_WIDTH,
  type Building,
  type Intersection,
  type NumberRange,
  type Point,
  type Street,
  type StreetSign,
} from '@deliveras/shared';
import type { Address, AddressBook } from './address-book.ts';
import { edgeNormal, nearestOnSegment, RingIndex } from './planar.ts';
import { longestRun, StreetLine, type Place } from './street-line.ts';

/** How fast numbers rise along a street where no known address says otherwise. */
export const METRES_PER_NUMBER = 6;
/** Wider houses get a second number, like two entrances. Metres. */
const FRONT_PER_NUMBER = 22;
/** Narrower walls are corners and light wells. */
const MIN_FRONT = 3.5;
/** Same as the shop windows of the client: a plate hangs between two of them. */
const SHOP_BAY = 4;
/** A plate stays this far from the end of its wall. */
const FROM_CORNER = 0.6;
/** Plates of one side of the street are at least this far apart. */
const MIN_SPACING = 7;
/** Room for the shop signs beside a known address. */
const FROM_KNOWN = 10;
/** Gardens and forecourts: a house this far behind the pavement still belongs to the street. */
const SETBACK = 7;
/** Cosines: how squarely a wall must look at the street, and how much it may be turned away from its line. */
const FACING = 0.8;

/** Part of a wall that could carry a number. */
interface Front {
  street: string;
  length: number;
  /** Left end seen from the street, and the direction from there to the right end. */
  left: Point;
  along: Point;
  normal: Point;
}

type Reached = Pick<Street, 'key' | 'paths' | 'width'> & { minX: number; maxX: number; minZ: number; maxZ: number };

/** Streets with the box in which a house can belong to them, so that most are ruled out at a glance. */
function withReach(streets: readonly Street[]): Reached[] {
  return streets.map(({ key, paths, width }) => {
    const [xs, zs] = [paths.flat().map(([x]) => x), paths.flat().map(([, z]) => z)];
    const reach = width / 2 + SIDEWALK_WIDTH + SETBACK;
    return {
      key,
      paths,
      width,
      minX: Math.min(...xs) - reach,
      maxX: Math.max(...xs) + reach,
      minZ: Math.min(...zs) - reach,
      maxZ: Math.max(...zs) + reach,
    };
  });
}

/** The street a wall looks at from its own pavement. */
function streetOf(middle: Point, normal: Point, streets: readonly Reached[], walls: RingIndex): string | undefined {
  let best: { street: string; gap: number } | undefined;
  for (const { key, paths, width, minX, maxX, minZ, maxZ } of streets) {
    if (middle[0] < minX || middle[0] > maxX || middle[1] < minZ || middle[1] > maxZ) continue;
    for (const path of paths) {
      for (let index = 1; index < path.length; index += 1) {
        const [a, b] = [path[index - 1]!, path[index]!];
        const nearest = nearestOnSegment(middle, a, b);
        const [dx, dz] = [nearest[0] - middle[0], nearest[1] - middle[1]];
        const distance = Math.hypot(dx, dz);
        const gap = distance - width / 2;
        if (gap > SIDEWALK_WIDTH + SETBACK || (best && gap >= best.gap)) continue;
        const across = Math.abs((b[0] - a[0]) * normal[0] + (b[1] - a[1]) * normal[1]);
        const isAlongside = across < (1 - FACING ** 2) ** 0.5 * Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (isAlongside && dx * normal[0] + dz * normal[1] > FACING * distance) best = { street: key, gap };
      }
    }
  }
  if (!best) return undefined;
  for (let out = 1; out < best.gap; out += 1.5) {
    if (walls.contains([middle[0] + normal[0] * out, middle[1] + normal[1] * out])) return undefined;
  }
  return best.street;
}

/** The longest wall of a house on every street it looks at. */
function frontsOf({ footprint, sides }: Building, streets: readonly Reached[], walls: RingIndex): Front[] {
  const fronts = new Map<string, Front>();
  for (const [index, right] of footprint.entries()) {
    if (sides[index] !== Side.Front) continue;
    const left = footprint[(index + 1) % footprint.length]!;
    const length = Math.hypot(right[0] - left[0], right[1] - left[1]);
    if (length < MIN_FRONT) continue;
    const normal = edgeNormal(footprint, index);
    const street = streetOf([(left[0] + right[0]) / 2, (left[1] + right[1]) / 2], normal, streets, walls);
    if (!street || (fronts.get(street)?.length ?? 0) >= length) continue;
    const along: Point = [(right[0] - left[0]) / length, (right[1] - left[1]) / length];
    fronts.set(street, { street, length, left, along, normal });
  }
  return [...fronts.values()];
}

/** Where the plates of a wall go: spread evenly, then moved to the nearest pier between two shop windows. */
function platesOn({ length, left, along, normal }: Front): Array<Pick<Address, 'door' | 'normal'>> {
  const plates = Math.max(1, Math.round(length / FRONT_PER_NUMBER));
  const bay = length / Math.max(1, Math.round(length / SHOP_BAY));
  return Array.from({ length: plates }, (_, index) => {
    const pier = Math.round((((index + 0.5) / plates) * length) / bay) * bay;
    const metres = Math.min(length - FROM_CORNER, Math.max(FROM_CORNER, pier));
    return { door: [left[0] + along[0] * metres, left[1] + along[1] * metres], normal };
  });
}

type Known = Place & { number: number };

/** Numbers that rise in step with the known addresses, on both sides of the street alike. */
function numbersAlong(known: readonly Known[], side: Place['side']): (metres: number) => number {
  const steps = [{ metres: 0, number: 0 }];
  // Those of the own side come first: the others only count where they fit in between.
  for (const place of known.toSorted(
    (a, b) => Number(b.side === side) - Number(a.side === side) || a.metres - b.metres,
  )) {
    const next = steps.findIndex(({ metres }) => metres > place.metres);
    const [before, after] = [steps.at(next < 0 ? -1 : next - 1)!, next < 0 ? undefined : steps[next]!];
    if (place.metres <= before.metres || place.number <= before.number) continue;
    if (after && place.number >= after.number) continue;
    steps.splice(next < 0 ? steps.length : next, 0, place);
  }
  return (metres) => {
    const next = steps.findIndex((step) => step.metres > metres);
    if (next === 0) return 0;
    const before = steps.at(next < 0 ? -1 : next - 1)!;
    const after = steps[next];
    if (!after) return before.number + (metres - before.metres) / METRES_PER_NUMBER;
    const share = (metres - before.metres) / (after.metres - before.metres);
    return before.number + share * (after.number - before.number);
  };
}

/** The nearest odd or even number. */
const withParity = (value: number, side: Place['side']): number =>
  side === 1 ? 2 * Math.round((value - 1) / 2) + 1 : 2 * Math.round(value / 2);

/**
 * Gives every house along the named streets a number, so that riders can tell which way the numbers rise and how
 * far it still is. Odd numbers on one side, even ones on the other, always rising, in step with the addresses that
 * are already in the book.
 */
export function numberHouses(
  book: AddressBook,
  streets: readonly Street[],
  lines: ReadonlyMap<string, readonly Point[]>,
  buildings: readonly Building[],
): void {
  const walls = new RingIndex(buildings.map(({ footprint }) => footprint));
  const reached = withReach(streets);
  const fronts = Map.groupBy(
    buildings.flatMap((building) => frontsOf(building, reached, walls)),
    ({ street }) => street,
  );
  const addresses = Map.groupBy(book.all(), ({ streetKey }) => streetKey);
  for (const [streetKey, line] of lines) {
    const street = new StreetLine(line);
    const place = <Spot extends { door: Point }>(spot: Spot): Array<Spot & Place> => {
      const found = street.locate(spot.door);
      return found ? [{ ...spot, ...found }] : [];
    };
    const known = (addresses.get(streetKey) ?? []).flatMap(place).toSorted((a, b) => a.metres - b.metres);
    const plates = (fronts.get(streetKey) ?? []).flatMap(platesOn).flatMap(place);
    for (const side of [1, -1] as const) {
      const numberAt = numbersAlong(known, side);
      const own = known.filter((address) => address.side === side);
      let last = { metres: -Infinity, number: 0 };
      for (const { metres, door, normal } of plates
        .filter((plate) => plate.side === side)
        .toSorted((a, b) => a.metres - b.metres)) {
        const passed = own.findLast((address) => address.metres <= metres);
        const next = own.find((address) => address.metres > metres);
        if ([passed, next].some((address) => address && Math.abs(address.metres - metres) < FROM_KNOWN)) continue;
        if (metres - last.metres < MIN_SPACING) continue;
        const least = Math.max(last.number, passed?.number ?? 0) + 1;
        const number = Math.max(withParity(numberAt(metres), side), withParity(least + 0.5, side));
        if (numberAt(metres) <= 0 || (next && number >= next.number)) continue;
        book.add({ streetKey, number, door, normal });
        last = { metres, number };
      }
    }
  }
}

/** Crossings closer together than this are one corner to a rider. */
const ONE_CORNER = 12;
/** Past an empty block a sign tells about the next one, but not from further away than this. */
const RANGE_REACH = 300;

/** Street name plates that also say which numbers come next on either side, as on a real corner. */
export function addNumberRanges(
  signs: readonly StreetSign[],
  streets: readonly Street[],
  intersections: readonly Intersection[],
  addresses: readonly Address[],
): StreetSign[] {
  const keyOf = (street: number): string => streets[street]!.key;
  const numbers = Map.groupBy(addresses, ({ streetKey }) => streetKey);
  const byStreet = new Map(
    [...Map.groupBy(streets, ({ key }) => key)].map(([key, parts]) => {
      const line = new StreetLine(longestRun(parts.flatMap(({ paths }) => paths)));
      const metresTo = (spot: Point): number => line.locate(spot)?.metres ?? 0;
      return [
        key,
        {
          line,
          corners: intersections
            .filter(({ arms }) => arms.some(({ street }) => keyOf(street) === key))
            .map(({ at }) => ({ at, metres: metresTo(at) })),
          houses: (numbers.get(key) ?? []).map(({ door, number }) => ({ number, metres: metresTo(door) })),
        },
      ];
    }),
  );

  /** The numbers of the first block with any, up or down the street. */
  const rangeFrom = (key: string, from: number, way: 1 | -1): NumberRange | undefined => {
    const { corners, houses } = byStreet.get(key)!;
    const ahead = (metres: number): number => (metres - from) * way;
    const blockEnds = corners.map(({ metres }) => ahead(metres)).filter((metres) => metres > ONE_CORNER);
    const inReach = houses.filter(({ metres }) => ahead(metres) > 0 && ahead(metres) < RANGE_REACH);
    if (inReach.length === 0) return undefined;
    const nearest = Math.min(...inReach.map(({ metres }) => ahead(metres)));
    const end = Math.min(...blockEnds.filter((metres) => metres > nearest));
    const block = inReach.filter(({ metres }) => ahead(metres) < end).map(({ number }) => number);
    return [Math.min(...block), Math.max(...block)];
  };

  return signs.map((sign) => ({
    ...sign,
    blades: sign.blades.map((blade) => {
      const key = keyOf(blade.street);
      const { line, corners } = byStreet.get(key)!;
      const distanceTo = ({ at }: { at: Point }): number => Math.hypot(at[0] - sign.at[0], at[1] - sign.at[1]);
      const corner = corners.toSorted((a, b) => distanceTo(a) - distanceTo(b))[0];
      const dir = corner && line.directionAt(corner.at);
      if (!corner || !dir) return blade;
      const isUpToTheRight = Math.cos(blade.rotY) * dir[0] - Math.sin(blade.rotY) * dir[1] > 0;
      const [up, down] = [rangeFrom(key, corner.metres, 1), rangeFrom(key, corner.metres, -1)];
      const [left, right] = isUpToTheRight ? [down, up] : [up, down];
      return { ...blade, ...(left && { left }), ...(right && { right }) };
    }),
  }));
}
