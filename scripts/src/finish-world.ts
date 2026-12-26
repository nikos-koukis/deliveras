import {
  CAR_SIZE,
  GreenKind,
  StreetSurface,
  TreeKind,
  type Building,
  type HouseNumber,
  type Intersection,
  type Landmark,
  type ParkedCar,
  type ParkingBay,
  type Point,
  type POI,
  type PoiAnchor,
  type Street,
  type StreetLamp,
  type StreetSign,
  type Tree,
  type WorldData,
} from '@deliveras/shared';
import { ZONE_FROM_DOOR, type Address } from './address-book.ts';
import type { CityPlan } from './city-plan.ts';
import { DrivenArea, swingFor } from './driven-area.ts';
import { addNumberRanges } from './house-numbers.ts';
import { buildTrafficNetwork } from './lanes.ts';
import { fitLane, keepPassable } from './passing-room.ts';
import {
  boxAround,
  distanceToRing,
  distanceToSegment,
  isInsideRing,
  PointIndex,
  RingIndex,
  RoadIndex,
  signedArea,
} from './planar.ts';
import { createRandom, pickInt, type Random } from './random.ts';
import { placeStreetSigns, plateEnds } from './street-signs.ts';
import { placeTrafficSigns } from './traffic-signs.ts';

const DECOR_SEED = 1821;
const CAR_TINT_COUNT = 6;
/** A lamp every so many metres, on alternate sides of wide streets. */
const LAMP_STEP = 27;
/** Traffic light poles keep this far from the walls. */
const POLE_CLEARANCE = 0.35;
/** Below this width there is no room to park next to two-way traffic. */
const TWO_WAY_PARKING_WIDTH = 12;
/** Streets with real mapped trees do not get invented ones. */
const MAPPED_TREE_REACH = 20;
/** Two rows of bays share an aisle. Metres. */
const PARKING = { bay: 2.5, depth: 5, aisle: 6, share: 0.6, fromWall: 1.4 } as const;
/** One tree in every square of this size, where the dice allow it. */
const GREEN_TREES = {
  [GreenKind.Lawn]: { step: 9, share: 0.6 },
  [GreenKind.Wild]: { step: 13, share: 0.4 },
} as const;
/** Smaller car parks get by with the light of the street. Square metres. */
const LIT_CAR_PARK = 900;
const SHORE_LAMP = { step: 30, fromEdge: 2.6 } as const;

/** `+ 0` turns -0 into 0, which JSON cannot represent. */
const roundTo = (value: number, digits: number): number => Number(value.toFixed(digits)) + 0;
const roundPoint = ([x, z]: Point): Point => [roundTo(x, 2), roundTo(z, 2)];
/** Good enough for lawns and everything past the bounds, and a good deal shorter. */
const roundRoughly = ([x, z]: Point): Point => [roundTo(x, 1), roundTo(z, 1)];
const roundBuilding = (building: Building, round: (point: Point) => Point): Building => ({
  ...building,
  footprint: building.footprint.map(round),
  height: roundTo(building.height, 1),
});
const roundLandmark = ({ outline, foot, size, ...rest }: Landmark): Landmark => ({
  ...rest,
  at: roundPoint(rest.at),
  rotY: roundTo(rest.rotY, 4),
  ...(size && { size: roundPoint(size) }),
  ...(outline && { outline: outline.map(roundPoint) }),
  ...(foot && { foot: foot.map(roundPoint) }),
});

/** Rotation about y that turns a +z-facing sign towards `normal`. */
export const facing = ([nx, nz]: Point): number => Math.atan2(nx, nz);
/** The same for vehicles, whose models look towards -z. */
const heading = ([dx, dz]: Point): number => Math.atan2(-dx, -dz);

function crossStreetFor(address: Address, streets: readonly Street[], intersections: readonly Intersection[]): string {
  let best: { label: string; distance: number } | undefined;
  for (const { at, arms } of intersections) {
    if (!arms.some((arm) => streets[arm.street]!.key === address.streetKey)) continue;
    const other = arms.find((arm) => streets[arm.street]!.key !== address.streetKey);
    if (!other) continue;
    const distance = Math.hypot(at[0] - address.door[0], at[1] - address.door[1]);
    if (!best || distance < best.distance) best = { label: streets[other.street]!.label, distance };
  }
  if (!best) throw new Error(`"${address.streetKey}" ${address.number} has no crossing street`);
  return best.label;
}

function resolveAnchors(plan: CityPlan, pois: readonly POI[]): Record<string, PoiAnchor> {
  const labels = new Map(plan.streets.map((street) => [street.key, street.label]));
  const anchors: Record<string, PoiAnchor> = {};
  for (const poi of pois) {
    if (anchors[poi.id]) throw new Error(`Duplicate POI id "${poi.id}"`);
    const address = plan.addresses.get(poi.street, poi.number);
    const { door, normal } = address;
    anchors[poi.id] = {
      door: roundPoint(door),
      zone: roundPoint([door[0] + normal[0] * ZONE_FROM_DOOR, door[1] + normal[1] * ZONE_FROM_DOOR]),
      rotY: roundTo(facing(normal), 4),
      streetLabel: labels.get(poi.street)!,
      crossStreetLabel: crossStreetFor(address, plan.streets, plan.intersections),
    };
  }
  return anchors;
}

/** Walks a polyline and reports evenly spaced points with their direction. */
function* walk(path: readonly Point[], step: number): Generator<{ at: Point; dir: Point }> {
  let carry = step / 2;
  for (let index = 1; index < path.length; index += 1) {
    const [ax, az] = path[index - 1]!;
    const [bx, bz] = path[index]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length === 0) continue;
    const dir: Point = [(bx - ax) / length, (bz - az) / length];
    for (; carry < length; carry += step) yield { at: [ax + dir[0] * carry, az + dir[1] * carry], dir };
    carry -= length;
  }
}

/** Whether there are `clearance` metres between a point and every building. */
const isClearOf = (solids: CityPlan['solids'], at: Point, clearance: number): boolean =>
  !solids.some((ring) => isInsideRing(at, ring) || distanceToRing(at, ring) < clearance);

interface Decor {
  trees: Tree[];
  cars: ParkedCar[];
  lamps: StreetLamp[];
}

/** The corners of a parked car, and the middles of its sides. */
const cornersOf = ({ at, rotY }: ParkedCar): Point[] =>
  [-1, 0, 1].flatMap((end) =>
    [-1, 1].map((side): Point => {
      const [ahead, right] = [(end * CAR_SIZE.length) / 2, (side * CAR_SIZE.width) / 2];
      return [
        at[0] - Math.sin(rotY) * ahead + Math.cos(rotY) * right,
        at[1] - Math.cos(rotY) * ahead - Math.sin(rotY) * right,
      ];
    }),
  );

const hasParking = ({ oneWay, width }: Pick<Street, 'oneWay' | 'width'>): boolean =>
  oneWay || width >= TWO_WAY_PARKING_WIDTH;

function decorateStreets(plan: CityPlan, anchors: readonly PoiAnchor[], random: Random): Decor {
  const crossings = new PointIndex(
    plan.intersections.map((crossing) => crossing.at),
    20,
  );
  const zones = new PointIndex(
    anchors.map((anchor) => anchor.zone),
    20,
  );
  const mapped = new PointIndex(plan.trees, MAPPED_TREE_REACH);
  const roads = new RoadIndex([...plan.streets, ...plan.byways]);
  const byways = new RoadIndex(plan.byways);

  const trees: Tree[] = [];
  const cars: ParkedCar[] = [];
  const lamps: StreetLamp[] = [];
  for (const street of [...plan.streets, ...plan.byways.map((byway) => ({ ...byway, oneWay: false }))]) {
    // Cars park on the right, trees and lamps stand on the left. Traffic lanes count on this.
    const carSide = 1;
    const isPedestrian = street.surface === StreetSurface.Pedestrian;
    const otherStreets = new RoadIndex(plan.streets.filter(({ paths }) => paths !== street.paths));
    for (const path of street.paths) {
      if (!isPedestrian && hasParking(street)) {
        for (const { at, dir } of walk(path, 5.6)) {
          if (random() > 0.6) continue;
          const offset = carSide * (street.width / 2 - 1.1);
          const spot: Point = [at[0] - dir[1] * offset, at[1] + dir[0] * offset];
          if (crossings.hasWithin(at, 14) || zones.hasWithin(spot, 11) || !isClearOf(plan.solids, spot, 1.2)) continue;
          if (byways.covers(spot, 2.5)) continue;
          const car = {
            at: roundPoint(spot),
            rotY: roundTo(heading(dir) + (random() - 0.5) * 0.08, 3),
            tint: pickInt(random, 0, CAR_TINT_COUNT - 1),
          };
          // Left out only now, so that the dice fall the same way for the rest of the city.
          if (!otherStreets.covers(spot, CAR_SIZE.length / 2)) cars.push(car);
        }
      }
      for (const { at, dir } of walk(path, isPedestrian ? 14 : 17)) {
        if (random() > 0.55) continue;
        const side = isPedestrian ? (random() < 0.5 ? 1 : -1) : -carSide;
        const offset = side * (street.width / 2 + 0.6);
        const spot: Point = [at[0] - dir[1] * offset, at[1] + dir[0] * offset];
        if (crossings.hasWithin(at, 14) || zones.hasWithin(spot, 8) || !isClearOf(plan.solids, spot, 0.6)) continue;
        if (mapped.hasWithin(spot, MAPPED_TREE_REACH) || roads.covers(spot, 0.3)) continue;
        trees.push({ at: roundPoint(spot), kind: TreeKind.Orange, scale: roundTo(0.85 + random() * 0.35, 2) });
      }
      for (const [index, { at, dir }] of [...walk(path, LAMP_STEP)].entries()) {
        if (crossings.hasWithin(at, 7)) continue;
        const first = street.width >= 9 && index % 2 === 1 ? 1 : -1;
        // Where a house stands right at the kerb, the lamp goes across the street.
        for (const side of [first, -first]) {
          const offset = side * (street.width / 2 + 0.45);
          const spot: Point = [at[0] - dir[1] * offset, at[1] + dir[0] * offset];
          if (!isClearOf(plan.solids, spot, 0.3) || roads.covers(spot, 0.2)) continue;
          lamps.push({ at: roundPoint(spot), rotY: roundTo(facing([dir[1] * side, -dir[0] * side]), 3) });
          break;
        }
      }
    }
  }
  return { trees, cars, lamps };
}

/** Trees that are on the map. It does not say which kind, so guess from where they stand. */
function plantMapped(plan: CityPlan, random: Random): Tree[] {
  return plan.trees.map((at) => {
    const isInSquare = plan.squares.some(({ outline }) => isInsideRing(at, outline));
    const kind = !isInSquare || random() < 0.4 ? TreeKind.Orange : random() < 0.6 ? TreeKind.Pine : TreeKind.Palm;
    return { at: roundPoint(at), kind, scale: roundTo(0.9 + random() * 0.4, 2) };
  });
}

/** Lamps around the edge of every square and larger car park, looking in. */
function lightSquares(plan: CityPlan): StreetLamp[] {
  const places = [
    ...plan.squares.map(({ outline }) => ({ outline, step: 16 })),
    ...plan.carParks
      .filter((outline) => Math.abs(signedArea(outline)) / 2 > LIT_CAR_PARK)
      .map((outline) => ({ outline, step: 26 })),
  ];
  return places.flatMap(({ outline, step }) =>
    [...walk([...outline, outline[0]!], step)].map(({ at, dir }) => {
      // Outlines run clockwise on the map, so inwards is to the right.
      const inwards: Point = [-dir[1], dir[0]];
      return {
        at: roundPoint([at[0] + inwards[0] * 1.5, at[1] + inwards[1] * 1.5]),
        rotY: roundTo(facing(inwards), 3),
      };
    }),
  );
}

/** Rows of bays along the longer side of every car park, clear of its walls and service roads. */
function layOutParking(plan: CityPlan, random: Random): { bays: ParkingBay[]; cars: ParkedCar[] } {
  const roads = new RoadIndex([...plan.streets, ...plan.byways]);
  const bays: ParkingBay[] = [];
  const cars: ParkedCar[] = [];
  const reach = PARKING.depth / 2;
  for (const outline of plan.carParks) {
    const { centre, along, length, width } = boxAround(outline);
    const across: Point = [-along[1], along[0]];
    /** Bay, aisle, bay: rows two by two, back to back with the next pair. */
    const pair = PARKING.depth * 2 + PARKING.aisle;
    for (let start = -width / 2; start + PARKING.depth <= width / 2; start += pair) {
      for (const [row, aisleSide] of [
        [start + reach, 1],
        [start + PARKING.depth + PARKING.aisle + reach, -1],
      ] as const) {
        for (let step = -length / 2 + PARKING.bay; step <= length / 2 - PARKING.bay; step += PARKING.bay) {
          const at: Point = [
            centre[0] + along[0] * step + across[0] * row,
            centre[1] + along[1] * step + across[1] * row,
          ];
          const ends = [-1, 1].map((end): Point => [at[0] + across[0] * reach * end, at[1] + across[1] * reach * end]);
          if (![at, ...ends].every((point) => isInsideRing(point, outline) && !roads.covers(point, 0.4))) continue;
          if (!isClearOf(plan.solids, at, PARKING.fromWall)) continue;
          // Nose in, tail to the aisle.
          const nose = heading([-across[0] * aisleSide, -across[1] * aisleSide]);
          bays.push({ at: roundPoint(at), rotY: roundTo(nose, 3) });
          if (random() > PARKING.share) continue;
          const turn = random() < 0.3 ? Math.PI : 0;
          cars.push({
            at: roundPoint(at),
            rotY: roundTo(nose + turn + (random() - 0.5) * 0.05, 3),
            tint: pickInt(random, 0, CAR_TINT_COUNT - 1),
          });
        }
      }
    }
  }
  return { bays, cars };
}

/** Trees over lawns and wild ground, away from paths, roads, walls and the trees that are mapped. */
function plantGreens(plan: CityPlan, random: Random): Tree[] {
  const trees: Tree[] = [];
  const mapped = new PointIndex(plan.trees, 8);
  const paths = new RoadIndex([...plan.streets, ...plan.byways, { paths: plan.trails, width: 2 }]);
  for (const { kind, outline } of plan.greens) {
    const { step, share } = GREEN_TREES[kind];
    const [xs, zs] = [outline.map(([x]) => x), outline.map(([, z]) => z)];
    for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step) {
      for (let z = Math.min(...zs) + step / 2; z < Math.max(...zs); z += step) {
        const spot: Point = [x + (random() - 0.5) * step * 0.8, z + (random() - 0.5) * step * 0.8];
        if (random() > share || !isInsideRing(spot, outline) || distanceToRing(spot, outline) < 1.2) continue;
        if (mapped.hasWithin(spot, 6) || paths.covers(spot, 1.2) || !isClearOf(plan.solids, spot, 2.5)) continue;
        // An excavation inside a park is wild ground, whatever the park around it says.
        if (
          kind === GreenKind.Lawn &&
          plan.greens.some((g) => g.kind === GreenKind.Wild && isInsideRing(spot, g.outline))
        )
          continue;
        if (plan.landmarks.some(({ at, size }) => size && Math.hypot(at[0] - spot[0], at[1] - spot[1]) < 9)) continue;
        const roll = random();
        trees.push({
          at: roundPoint(spot),
          kind: roll < 0.5 ? TreeKind.Pine : roll < 0.7 && kind === GreenKind.Lawn ? TreeKind.Palm : TreeKind.Orange,
          scale: roundTo(0.85 + random() * 0.45, 2),
        });
      }
    }
  }
  return trees;
}

/** Lamps along the quays, looking inland. */
function lightShore({ land, bounds, solids }: CityPlan): StreetLamp[] {
  return land.flatMap((ring) =>
    [...walk([...ring, ring[0]!], SHORE_LAMP.step)].flatMap(({ at, dir }) => {
      const inland: Point = [-dir[1], dir[0]];
      const spot: Point = [at[0] + inland[0] * SHORE_LAMP.fromEdge, at[1] + inland[1] * SHORE_LAMP.fromEdge];
      const isPlayable =
        spot[0] > bounds.minX && spot[0] < bounds.maxX && spot[1] > bounds.minZ && spot[1] < bounds.maxZ;
      return isPlayable && isClearOf(solids, spot, 0.4)
        ? [{ at: roundPoint(spot), rotY: roundTo(facing(inland), 3) }]
        : [];
    }),
  );
}

/** Rows of palms (and pines in the larger square) that leave the middle open for riding. */
function plantSquares(plan: CityPlan, random: Random): Tree[] {
  const trees: Tree[] = [];
  for (const { outline, isPark: isLawn } of plan.squares) {
    if (isLawn || plan.trees.some((tree) => isInsideRing(tree, outline))) continue;
    const xs = outline.map(([x]) => x);
    const zs = outline.map(([, z]) => z);
    const [x0, x1, z0, z1] = [Math.min(...xs) + 5, Math.max(...xs) - 5, Math.min(...zs) + 5, Math.max(...zs) - 5];
    const isPark = (x1 - x0) * (z1 - z0) > 8_000;
    const step = isPark ? 15 : 12;
    for (let x = x0; x <= x1; x += step) {
      for (let z = z0; z <= z1; z += step) {
        const edge = Math.min(x - x0, x1 - x, z - z0, z1 - z);
        const spot: Point = [x + (random() - 0.5) * 3, z + (random() - 0.5) * 3];
        const isBlocked =
          plan.spawns.some(({ at }) => Math.hypot(at[0] - spot[0], at[1] - spot[1]) < 6) ||
          plan.landmarks.some(({ at }) => Math.hypot(at[0] - spot[0], at[1] - spot[1]) < 13) ||
          !isInsideRing(spot, outline);
        // Small squares only get a border of palms; the park is planted all over, thinner inside.
        if (isBlocked || (!isPark && edge > step) || random() < (isPark ? 0.35 : 0.45)) continue;
        trees.push({
          at: roundPoint(spot),
          kind: isPark && random() < 0.5 ? TreeKind.Pine : TreeKind.Palm,
          scale: roundTo(0.9 + random() * 0.45, 2),
        });
      }
    }
  }
  return trees;
}

/** Metres along the wall from the door of a shop to its number: clear of the board over the door and the flag beside it. */
const BESIDE_SHOP = { left: -3.95, right: 4.2 } as const;
/** A plate sticks out over the pavement. Closer to a street name than this, one would cover the other. Metres. */
const PLATE_REACH = 1.6;

/** House numbers hang right over the door, except at the shops of the game, where the name of the shop is. */
function toHouseNumbers(
  addresses: readonly Address[],
  pois: readonly POI[],
  streetSigns: readonly StreetSign[],
  walls: RingIndex,
): HouseNumber[] {
  const keyOf = (street: string, number: number): string => `${street} ${number}`;
  const byAddress = new Map(pois.map((poi) => [keyOf(poi.street, poi.number), poi]));
  const names = streetSigns.flatMap(({ blades, scale }) => blades.map((blade) => plateEnds(blade, scale)));

  /** Both sides of its board, so that riders from either end of the street see one. The shop next door keeps its own. */
  const besideShop = ({ door, normal }: Address, hasNeighbour: boolean): Point[] => {
    const at = (along: number, out = 0): Point => [
      door[0] + normal[1] * along + normal[0] * out,
      door[1] - normal[0] * along + normal[1] * out,
    ];
    const hasWall = (along: number): boolean => walls.contains(at(along, -0.3)) && !walls.contains(at(along, 0.3));
    const spots = [BESIDE_SHOP.left, ...(hasNeighbour ? [] : [BESIDE_SHOP.right])].filter(hasWall);
    return (spots.length > 0 ? spots : [BESIDE_SHOP.right]).map((along) => at(along));
  };

  return addresses.flatMap((address) => {
    const { streetKey, door, normal, number } = address;
    const poi = byAddress.get(keyOf(streetKey, number));
    // An address of the game must have its number, whatever else hangs there.
    if (!poi && names.some(([a, b]) => distanceToSegment(door, a, b) < PLATE_REACH)) return [];
    const spots = poi && 'type' in poi ? besideShop(address, poi.cue !== undefined) : [door];
    return spots.map((at) => ({ at: roundPoint(at), rotY: roundTo(facing(normal), 3), number }));
  });
}

/** Turns a city plan into the final world: POI anchors, plates, parked cars and trees. */
export function finishWorld(plan: CityPlan, pois: readonly POI[]): WorldData {
  const random = createRandom(DECOR_SEED);
  const anchors = resolveAnchors(plan, pois);
  const decor = decorateStreets(plan, Object.values(anchors), random);
  const parking = layOutParking(plan, random);
  const walls = new RingIndex(plan.solids);
  const roads = new RoadIndex([...plan.streets, ...plan.byways]);
  const { lanes, signals, links, approaches } = buildTrafficNetwork(
    plan.streets,
    plan.lights,
    (at) => isClearOf(plan.solids, at, POLE_CLEARANCE),
    { fitLane: (line) => fitLane(line, walls), swingFor: (from, to) => swingFor(from, to, walls, roads) },
  );
  const driven = new DrivenArea(lanes);
  const isDriven = (at: Point): boolean => driven.covers(at);
  const isBesideCars = ({ at }: { at: Point }): boolean => !isDriven(at);
  const { addresses, buildings, solids, trees: mappedTrees, lights: _, carParks, outskirts, ...rest } = plan;
  const streetSigns = addNumberRanges(
    placeStreetSigns(plan.streets, plan.byways, plan.intersections, solids, isDriven),
    plan.streets,
    plan.intersections,
    addresses.all(),
  );
  const {
    cars,
    trees: allTrees,
    lamps: allLamps,
  } = keepPassable(
    lanes,
    walls,
    {
      cars: decor.cars.filter((car) => !cornersOf(car).some(isDriven)),
      trees: [
        ...(mappedTrees.length > 0 ? plantMapped(plan, random) : []),
        ...decor.trees,
        ...plantSquares(plan, random),
        ...plantGreens(plan, random),
      ].filter(isBesideCars),
      lamps: [...decor.lamps, ...lightSquares(plan), ...lightShore(plan)].filter(isBesideCars),
    },
    signals.map(({ at }) => at),
  );
  const trafficSigns = placeTrafficSigns({
    streets: plan.streets,
    intersections: plan.intersections,
    links,
    approaches,
    solids,
    poles: [...allTrees, ...allLamps, ...signals, ...streetSigns].map(({ at }) => at),
    streetSigns,
    carParks,
    hasParking,
    isDriven,
  });
  return {
    ...rest,
    streets: rest.streets.map((street) => ({ ...street, paths: street.paths.map((path) => path.map(roundPoint)) })),
    byways: rest.byways.map((byway) => ({ ...byway, paths: byway.paths.map((path) => path.map(roundPoint)) })),
    trails: rest.trails.map((path) => path.map(roundRoughly)),
    rails: rest.rails.map((path) => path.map(roundPoint)),
    yards: rest.yards.map((ring) => ring.map(roundRoughly)),
    bays: parking.bays,
    greens: rest.greens.map((green) => ({ ...green, outline: green.outline.map(roundRoughly) })),
    land: rest.land.map((ring) => ring.map(roundPoint)),
    outskirts: {
      buildings: outskirts.buildings.map((building) => roundBuilding(building, roundRoughly)),
      roads: outskirts.roads.map((road) => ({ ...road, paths: road.paths.map((path) => path.map(roundRoughly)) })),
    },
    landmarks: rest.landmarks.map(roundLandmark),
    squares: rest.squares.map((square) => ({ ...square, outline: square.outline.map(roundPoint) })),
    buildings: buildings.map((building) => roundBuilding(building, roundPoint)),
    solids: solids.map((ring) => ring.map(roundPoint)),
    streetSigns: streetSigns.map((sign) => ({
      ...sign,
      at: roundPoint(sign.at),
      blades: sign.blades.map((blade) => ({ ...blade, at: roundPoint(blade.at), rotY: roundTo(blade.rotY, 3) })),
    })),
    houseNumbers: toHouseNumbers(addresses.all(), pois, streetSigns, walls),
    trees: allTrees,
    cars: [...cars, ...parking.cars],
    lamps: allLamps,
    lanes: lanes.map((lane) => ({ ...lane, points: lane.points.map(roundPoint) })),
    signals: signals.map((signal) => ({ ...signal, at: roundPoint(signal.at), rotY: roundTo(signal.rotY, 3) })),
    trafficSigns: trafficSigns.map((sign) => ({ ...sign, at: roundPoint(sign.at), rotY: roundTo(sign.rotY, 2) })),
    anchors,
  };
}
