import {
  Side,
  SIDEWALK_WIDTH,
  StreetSurface,
  WorldSource,
  type Building,
  type Byway,
  type Intersection,
  type Point,
  type POI,
  type SpawnPoint,
  type Square,
  type Street,
} from '@deliveras/shared';
import { AddressBook, ZONE_FROM_DOOR, type Address } from './address-book.ts';
import type { CityPlan } from './city-plan.ts';
import { toLatin, toSignText, toStreetKey } from './greek.ts';
import {
  isNamedStreet,
  readByways,
  readCarParks,
  readGreens,
  readLand,
  readOuterRoads,
  readQuays,
  readRails,
  readTrails,
  ROAD_WIDTHS,
} from './osm-ground.ts';
import { hasOwnModel, readLandmarks, type LandmarkPlan } from './osm-landmarks.ts';
import {
  areaOf,
  BOUNDS,
  centreOf,
  isInBounds,
  isWithin,
  OUTSKIRTS_AREA,
  project,
  ringsOf,
  STREET_AREA,
  toPath,
  type Feature,
} from './osm-map.ts';
import {
  clipPath,
  distanceToRing,
  edgeNormal,
  nearestOnSegment,
  isInsideRing,
  RingIndex,
  type Ring,
} from './planar.ts';
import { createRandom, pickInt, type Random } from './random.ts';
import { fitWidth } from './street-width.ts';

/** Riders start in this street where it runs along the main square, the heart of the city. Distances in metres. */
const START = {
  street: 'korinthou',
  square: 'Πλατεία Γεωργίου',
  besideSquare: 8,
  fromKerb: 1,
  fromCorner: 5,
  /** The camera rides 6.4 behind: a rider any closer would stand in the picture. */
  gap: 8,
} as const;
/** Smaller greens are only kerbs and flower beds. */
const MIN_SQUARE_AREA = 400;

/** OSM spellings that differ from the names used by the POIs and the fallback. */
const LABEL_ALIASES: Readonly<Record<string, string>> = {
  'Δημητρίου Βότση': 'Βότση',
  'Αλ. Υψηλάντου': 'Υψηλάντου',
  'Αλεξάνδρου Υψηλάντου': 'Υψηλάντου',
  'Όθωνος-Αμαλίας': 'Όθωνος Αμαλίας',
};

const METRES_PER_NUMBER = 6;
const FLOOR_HEIGHT = 3.2;
const GROUND_FLOOR_HEIGHT = 3.8;
/** Building edges this close to a road centre line get shopfronts and balconies. */
const FRONTAGE_DISTANCE = 14;
/** Buildings around a square look onto it from further away. */
const SQUARE_FRONTAGE = 30;
/** A wall with nothing built this far ahead looks at open ground, not at a courtyard. */
const OPEN_GROUND_STEPS = [3, 6, 9, 12, 15, 18, 21];
/** Buildings this close to the bounds get balconies and colliders; the ones behind are a backdrop. */
const DETAIL_REACH = 45;
/** Mapped outlines of neighbours rarely touch exactly. */
const PARTY_GAP = 0.6;
const SEED = 2610;

const nodeKey = ([x, z]: Point): string => `${x.toFixed(1)}:${z.toFixed(1)}`;

function readStreets(features: readonly Feature[]): Street[] {
  const streets = new Map<string, Street>();
  for (const feature of features) {
    const { properties, geometry } = feature;
    if (geometry.type !== 'LineString' || !isNamedStreet(feature)) continue;
    const width = ROAD_WIDTHS[String(properties.highway)]!;
    const line = toPath(geometry.coordinates);
    const oneWay = properties.oneway === 'yes' || properties.oneway === '-1';
    const paths = clipPath(properties.oneway === '-1' ? line.toReversed() : line, STREET_AREA);
    if (paths.length === 0) continue;
    const name = String(properties.name);
    const label = LABEL_ALIASES[name] ?? name;
    const surface = properties.highway === 'pedestrian' ? StreetSurface.Pedestrian : StreetSurface.Asphalt;
    // One entry per name, surface and direction: these can change along a street.
    const id = `${label}|${surface}|${oneWay}`;
    const street = streets.get(id);
    if (street) {
      street.paths.push(...paths);
      street.width = Math.max(street.width, width);
    } else {
      const names = { key: toStreetKey(label), label, sign: toSignText(label), latin: toLatin(label) };
      streets.set(id, { ...names, surface, width, paths, oneWay });
    }
  }
  return [...streets.values()];
}

/** Intersections are the nodes shared by two or more differently named streets. */
function findIntersections(streets: readonly Street[]): Intersection[] {
  const nodes = new Map<string, Intersection>();
  for (const [streetIndex, street] of streets.entries()) {
    for (const path of street.paths) {
      for (const [index, at] of path.entries()) {
        const node = nodes.get(nodeKey(at)) ?? { at, arms: [] };
        for (const neighbour of [path[index - 1], path[index + 1]]) {
          if (!neighbour) continue;
          const length = Math.hypot(neighbour[0] - at[0], neighbour[1] - at[1]);
          if (length > 0) {
            node.arms.push({
              street: streetIndex,
              dir: [(neighbour[0] - at[0]) / length, (neighbour[1] - at[1]) / length],
            });
          }
        }
        nodes.set(nodeKey(at), node);
      }
    }
  }
  return [...nodes.values()].filter(
    ({ at, arms }) => isInBounds(at) && new Set(arms.map((arm) => streets[arm.street]!.key)).size > 1,
  );
}

/** The map has a block of flats with 24 floors, which the city does not. */
const MOST_FLOORS = 14;
/** Halls and warehouses cover a lot of ground and are low. */
const HALL = { area: 1_800, floors: 3 } as const;

/** Old low houses on small plots, five to seven floors on the rest, as in the real centre. */
function guessFloors(area: number, isOnQuay: boolean, random: Random): number {
  if (isOnQuay) return pickInt(random, 1, 2);
  if (area > HALL.area) return HALL.floors;
  if (area < 25) return 1;
  if (area < 90) return pickInt(random, 1, 3);
  return random() < 0.2 ? pickInt(random, 2, 3) : pickInt(random, 4, 7);
}

/** Every building gets its own dice, so adding one to the map leaves the others as they were. */
const diceFor = ([x, z]: Point): Random =>
  createRandom(SEED ^ Math.imul(Math.round(x * 4), 73_856_093) ^ Math.imul(Math.round(z * 4), 19_349_663));

/** What stands on the map, before anybody decides how it looks. */
interface Plot {
  footprint: Point[];
  properties: Feature['properties'];
}

function readPlots(features: readonly Feature[], isRelic: LandmarkPlan['isRelic']): Plot[] {
  return features.flatMap((feature) => {
    if (!feature.properties.building || feature.geometry.type === 'LineString' || hasOwnModel(feature)) return [];
    return ringsOf(feature)
      .filter((footprint) => {
        const centre = centreOf(footprint);
        return isWithin(centre, OUTSKIRTS_AREA) && !isRelic(feature, centre);
      })
      .map((footprint) => ({ footprint, properties: feature.properties }));
  });
}

/** Side streets are for living: only some of their houses have a shop downstairs. */
const SIDE_STREET = { width: 6, alley: 4.6, shops: 0.3 } as const;

interface Surroundings {
  neighbours: RingIndex;
  roads: ReadonlyArray<Pick<Street, 'paths' | 'width'>>;
  squares: readonly Square[];
  quays: ReadonlyArray<readonly Point[]>;
}

function toBuildings(plots: readonly Plot[], { neighbours, roads, squares, quays }: Surroundings): Building[] {
  const segments = roads.flatMap(({ paths, width }) =>
    paths.flatMap((path) => path.slice(1).map((end, index) => [path[index]!, end, width] as const)),
  );
  /** Whether a main street or a square, or only a side street, is in front of this wall, on the side it faces. */
  const frontageOf = (middle: Point, normal: Point): 'main' | 'side' | undefined => {
    const [x, z] = middle;
    /** Within 60° of straight ahead, however close: many old houses stand right at the kerb. */
    const isAhead = ([px, pz]: Point, distance: number): boolean =>
      (px - x) * normal[0] + (pz - z) * normal[1] > distance * 0.5;
    let widest = 0;
    for (const [a, b, width] of segments) {
      if (width <= widest) continue;
      // Cheap reject before the exact distance: ~3k segments × ~40k edges.
      if (x < Math.min(a[0], b[0]) - FRONTAGE_DISTANCE || x > Math.max(a[0], b[0]) + FRONTAGE_DISTANCE) continue;
      if (z < Math.min(a[1], b[1]) - FRONTAGE_DISTANCE || z > Math.max(a[1], b[1]) + FRONTAGE_DISTANCE) continue;
      const nearest = nearestOnSegment(middle, a, b);
      const distance = Math.hypot(nearest[0] - x, nearest[1] - z);
      if (distance < FRONTAGE_DISTANCE && isAhead(nearest, distance)) widest = width;
    }
    if (widest > SIDE_STREET.width) return 'main';
    const isOnSquare = squares.some(({ outline }) =>
      outline.some((from, index) => {
        const nearest = nearestOnSegment(middle, from, outline[(index + 1) % outline.length]!);
        const distance = Math.hypot(nearest[0] - x, nearest[1] - z);
        return distance < SQUARE_FRONTAGE && isAhead(nearest, distance);
      }),
    );
    return isOnSquare ? 'main' : widest > 0 ? 'side' : undefined;
  };
  /** Courtyards end at the next building; a car park or an empty lot does not. */
  const facesOpenGround = ([x, z]: Point, [nx, nz]: Point, own: Ring): boolean =>
    OPEN_GROUND_STEPS.every((out) => !neighbours.contains([x + nx * out, z + nz * out], own));

  return plots.map(({ footprint, properties }) => {
    const random = diceFor(centreOf(footprint));
    const levels = Number.parseFloat(String(properties['building:levels']));
    const metres = Number.parseFloat(String(properties.height));
    const isOnQuay = quays.some((quay) => isInsideRing(centreOf(footprint), quay));
    const floors = levels > 0 && levels <= MOST_FLOORS ? levels : guessFloors(areaOf(footprint), isOnQuay, random);
    const hasShop = !isOnQuay && random() < SIDE_STREET.shops;
    return {
      footprint,
      height: metres > 2 ? metres : GROUND_FLOOR_HEIGHT + (floors - 1) * FLOOR_HEIGHT,
      tint: pickInt(random, 0, 9),
      facade: floors <= 3 ? 0 : pickInt(random, 1, 2),
      sides: footprint
        .map(([ax, az], index) => {
          const [bx, bz] = footprint[(index + 1) % footprint.length]!;
          const middle: Point = [(ax + bx) / 2, (az + bz) / 2];
          const normal = edgeNormal(footprint, index);
          const outside: Point = [middle[0] + normal[0] * PARTY_GAP, middle[1] + normal[1] * PARTY_GAP];
          if (neighbours.contains(outside, footprint)) return Side.Party;
          const frontage = frontageOf(middle, normal);
          if (frontage) return hasShop || (frontage === 'main' && !isOnQuay) ? Side.Front : Side.Open;
          return facesOpenGround(middle, normal, footprint) ? Side.Open : Side.Back;
        })
        .join(''),
    };
  });
}

function readSquares(features: readonly Feature[]): Square[] {
  return features.flatMap((feature) => {
    const { place, leisure, name } = feature.properties;
    if ((place !== 'square' && leisure !== 'park') || typeof name !== 'string') return [];
    return ringsOf(feature)
      .filter((outline) => areaOf(outline) >= MIN_SQUARE_AREA && isInBounds(centreOf(outline), -20))
      .map((outline) => ({ label: name, outline, isPark: place !== 'square' }));
  });
}

const readPoints = (features: readonly Feature[], key: string, value: string): Point[] =>
  features.flatMap(({ properties, geometry }) => {
    if (geometry.type !== 'Point' || properties[key] !== value) return [];
    const at = project(geometry.coordinates[0], geometry.coordinates[1]);
    return isInBounds(at) ? [at] : [];
  });

/**
 * Riders start at the right-hand kerb, looking the way the traffic goes: one behind the other on every straight
 * piece of the starting street that runs along the main square, the longest first. Without that, along Maizonos.
 */
function placeSpawns(streets: readonly Street[], squares: readonly Square[]): SpawnPoint[] {
  const square = squares.find(({ label }) => label.startsWith(START.square));
  const pieces = streets
    .filter(({ key }) => key === START.street)
    .flatMap(({ paths, width }) =>
      paths.flatMap((path) =>
        path.slice(1).map((end, index) => {
          const [ax, az] = path[index]!;
          const length = Math.hypot(end[0] - ax, end[1] - az);
          const middle: Point = [(ax + end[0]) / 2, (az + end[1]) / 2];
          return { end, dir: [(end[0] - ax) / length, (end[1] - az) / length] as const, middle, width, length };
        }),
      ),
    )
    .filter(({ middle }) => square && distanceToRing(middle, square.outline) < START.besideSquare)
    .toSorted((a, b) => b.length - a.length);
  const besideSquare = pieces.flatMap(({ end, dir, width, length }) => {
    const aside = width / 2 - START.fromKerb;
    const spots: SpawnPoint[] = [];
    for (let back = START.fromCorner; back < length; back += START.gap) {
      spots.push({
        at: [end[0] - dir[0] * back - dir[1] * aside, end[1] - dir[1] * back + dir[0] * aside],
        rotY: Math.atan2(-dir[0], -dir[1]),
      });
    }
    return spots;
  });
  if (besideSquare.length > 0) return besideSquare;
  const run = clipToBounds(longestRun(streets.filter((street) => street.key === 'maizonos').flatMap((s) => s.paths)));
  const length = run.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - run[i]![0], z - run[i]![1]), 0);
  return [0.35, 0.42, 0.5, 0.58, 0.65].flatMap((share) => {
    const spot = pointAlong(run, share * length);
    return spot ? [{ at: spot.at, rotY: Math.atan2(-spot.dir[0], -spot.dir[1]) }] : [];
  });
}

/** Joins the pieces of a street end to end and returns the longest run, sea/east end first. */
export function longestRun(paths: readonly Point[][]): Point[] {
  const pending = paths.map((path) => [...path]);
  let best: Point[] = [];
  const lengthOf = (path: readonly Point[]): number =>
    path.slice(1).reduce((sum, [x, z], index) => sum + Math.hypot(x - path[index]![0], z - path[index]![1]), 0);
  while (pending.length > 0) {
    let run = pending.pop()!;
    for (let joined = true; joined;) {
      joined = false;
      for (const [index, piece] of pending.entries()) {
        const [head, tail] = [nodeKey(run[0]!), nodeKey(run.at(-1)!)];
        const [first, last] = [nodeKey(piece[0]!), nodeKey(piece.at(-1)!)];
        if (tail === first) run = [...run, ...piece.slice(1)];
        else if (tail === last) run = [...run, ...piece.toReversed().slice(1)];
        else if (head === last) run = [...piece, ...run.slice(1)];
        else if (head === first) run = [...piece.toReversed(), ...run.slice(1)];
        else continue;
        pending.splice(index, 1);
        joined = true;
        break;
      }
    }
    if (lengthOf(run) > lengthOf(best)) best = run;
  }
  if (best.length === 0) return [];
  const [start, end] = [best[0]!, best.at(-1)!];
  const runsAlongShore = Math.abs(end[0] - start[0]) > Math.abs(end[1] - start[1]);
  const isReversed = runsAlongShore ? start[0] < end[0] : start[1] > end[1];
  return isReversed ? best.toReversed() : best;
}

/** Clips a run to the playable area, so house number 1 is not out of reach. */
function clipToBounds(run: readonly Point[]): Point[] {
  const first = run.findIndex((point) => isInBounds(point, -20));
  const last = run.findLastIndex((point) => isInBounds(point, -20));
  return first < 0 ? [] : run.slice(first, last + 1);
}

function pointAlong(run: readonly Point[], metres: number): { at: Point; dir: Point } | undefined {
  let left = metres;
  for (let index = 1; index < run.length; index += 1) {
    const [ax, az] = run[index - 1]!;
    const [bx, bz] = run[index]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (left <= length && length > 0) {
      const dir: Point = [(bx - ax) / length, (bz - az) / length];
      return { at: [ax + dir[0] * left, az + dir[1] * left], dir };
    }
    left -= length;
  }
  return undefined;
}

/** First wall hit when walking from the road centre towards the building side. */
function findDoor(
  from: Point,
  towards: Point,
  buildings: readonly Building[],
): Pick<Address, 'door' | 'normal'> | undefined {
  const reach = 22;
  let best: { distance: number; normal: Point } | undefined;
  for (const { footprint } of buildings) {
    if (distanceToRing(from, footprint) > reach) continue;
    for (let index = 0; index < footprint.length; index += 1) {
      const distance = rayToEdge(from, towards, footprint, index);
      if (distance === undefined || distance > reach || (best && distance >= best.distance)) continue;
      best = { distance, normal: edgeNormal(footprint, index) };
    }
  }
  if (!best) return undefined;
  return {
    door: [from[0] + towards[0] * best.distance, from[1] + towards[1] * best.distance],
    normal: best.normal,
  };
}

function rayToEdge([ox, oz]: Point, [dx, dz]: Point, ring: Ring, index: number): number | undefined {
  const [ax, az] = ring[index]!;
  const [bx, bz] = ring[(index + 1) % ring.length]!;
  const [ex, ez] = [bx - ax, bz - az];
  const cross = dx * ez - dz * ex;
  if (Math.abs(cross) < 1e-6) return undefined;
  const along = ((ax - ox) * ez - (az - oz) * ex) / cross;
  const across = ((ax - ox) * dz - (az - oz) * dx) / cross;
  return along > 0 && across >= 0 && across <= 1 ? along : undefined;
}

/**
 * OSM rarely has house numbers in Patras, so each POI is placed by walking its street:
 * about 6 m per number, odd and even on opposite sides.
 */
function placeAddresses(pois: readonly POI[], streets: readonly Street[], buildings: readonly Building[]): AddressBook {
  const book = new AddressBook();
  const walls = new RingIndex(buildings.map(({ footprint }) => footprint));
  /** A door in a corner of the building would put its zone inside the next wall. */
  const hasRoom = ({ door, normal }: Pick<Address, 'door' | 'normal'>): boolean =>
    [ZONE_FROM_DOOR - 1, ZONE_FROM_DOOR, ZONE_FROM_DOOR + 1].every(
      (out) => !walls.contains([door[0] + normal[0] * out, door[1] + normal[1] * out]),
    );
  const byKey = Map.groupBy(streets, (street) => street.key);
  const runs = new Map<string, Point[]>();
  for (const poi of pois) {
    const parts = byKey.get(poi.street);
    if (!parts) throw new Error(`Street "${poi.street}" of POI "${poi.id}" is not in the GeoJSON`);
    let run = runs.get(poi.street);
    if (!run) {
      run = clipToBounds(longestRun(parts.flatMap((part) => part.paths)));
      runs.set(poi.street, run);
    }
    const length = run.slice(1).reduce((sum, [x, z], i) => sum + Math.hypot(x - run[i]![0], z - run[i]![1]), 0);
    // Short streets wrap around instead of failing: the number is only a label here.
    let metres = (poi.number * METRES_PER_NUMBER) % Math.max(length - 20, 1);
    const side = poi.number % 2 === 1 ? 1 : -1;
    let door: ReturnType<typeof findDoor>;
    let spot: ReturnType<typeof pointAlong>;
    // Slide along the street until there is a facade to put the door on.
    for (let tries = 0; tries < 40 && !door; tries += 1) {
      spot = pointAlong(run, 10 + metres);
      if (spot) door = findDoor(spot.at, [-spot.dir[1] * side, spot.dir[0] * side], buildings);
      if (door && !hasRoom(door)) door = undefined;
      metres = (metres + 5) % Math.max(length - 20, 1);
    }
    if (!spot) throw new Error(`Street "${poi.street}" is outside the playable area`);
    const towards: Point = [-spot.dir[1] * side, spot.dir[0] * side];
    const kerb = parts[0]!.width / 2 + SIDEWALK_WIDTH;
    book.add({
      streetKey: poi.street,
      number: poi.number,
      door: door?.door ?? [spot.at[0] + towards[0] * kerb, spot.at[1] + towards[1] * kerb],
      normal: door?.normal ?? [-towards[0], -towards[1]],
    });
  }
  return book;
}

/** Builds the city from a real OpenStreetMap export (© OpenStreetMap contributors, ODbL). */
export function buildOsmCity(features: readonly Feature[], pois: readonly POI[]): CityPlan {
  const unfitted = readStreets(features);
  if (unfitted.length === 0) throw new Error('The GeoJSON has no named streets inside central Patras');
  const { landmarks, solids, isRelic } = readLandmarks(features);
  const plots = readPlots(features, isRelic);
  const neighbours = new RingIndex(plots.map(({ footprint }) => footprint));
  const fit = <Road extends Byway>(road: Road): Road => ({ ...road, width: fitWidth(road, neighbours) });
  const streets = unfitted.map(fit);
  const byways = readByways(features).map(fit);
  const outerRoads = readOuterRoads(features);
  const squares = readSquares(features);
  const land = readLand(features);
  const quays = readQuays(land);
  /** Class says more about shops than space does, except in the alleys of the old town. */
  const asMapped = [...unfitted, ...readByways(features)].map((road, index) => {
    const fitted = [...streets, ...byways][index]!.width;
    return { ...road, width: fitted < SIDE_STREET.alley ? fitted : road.width };
  });
  const all = toBuildings(plots, { neighbours, roads: [...asMapped, ...outerRoads], squares, quays });
  const isNear = ({ footprint }: Building): boolean => isInBounds(centreOf(footprint), DETAIL_REACH);
  const buildings = all.filter(isNear);
  const carParks = readCarParks(features);
  return {
    source: WorldSource.Osm,
    bounds: BOUNDS,
    streets,
    byways,
    trails: readTrails(features),
    rails: readRails(features),
    yards: [...quays, ...carParks],
    carParks,
    greens: readGreens(features),
    land,
    outskirts: { buildings: all.filter((building) => !isNear(building)), roads: outerRoads },
    intersections: findIntersections(streets),
    buildings,
    solids: [...buildings.map((building) => building.footprint), ...solids],
    addresses: placeAddresses(pois, streets, buildings),
    squares,
    landmarks,
    spawns: placeSpawns(streets, squares),
    trees: readPoints(features, 'natural', 'tree'),
    lights: readPoints(features, 'highway', 'traffic_signals'),
  };
}
