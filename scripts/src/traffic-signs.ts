import {
  RoadSign,
  SIGN_BLADE,
  StreetSurface,
  type Intersection,
  type Point,
  type Street,
  type StreetSign,
  type TrafficSign,
} from '@deliveras/shared';
import { STOP_BACK, type Approach, type Link } from './lanes.ts';
import { distanceToSegment, nearestOnSegment, PointIndex, RingIndex, RoadIndex, type Ring } from './planar.ts';

/** Between the kerb and the pole, best first. Without a pavement it stands in the gutter. */
const FROM_KERB = [0.45, 0.25, 0.8, -0.1] as const;
/** Half a plate, so it does not cut into a wall. */
const WALL_CLEARANCE = 0.5;
const POLE_SPACING = 1;
/** From a pole to the nearest street name plate. */
const PLATE_SPACING = 0.75;
/** From here a driver should be able to read a sign, with nothing this close to the line of sight. */
const READING_DISTANCE = 13;
const SIGHT_CLEARANCE = 0.5;
/** Street names this close to a sign must stay readable. */
const NAME_REACH = 16;
const SIGHT_STEPS = Array.from({ length: 24 }, (_, step) => 0.2 + (step / 23) * 0.77);
/** Metres past the kerb of the crossing street where the signs at the mouth of a street start. */
const MOUTH = 1.6;
/** Tried one after the other, further from the crossing each time. */
const SHIFTS = [0, 1.2, 2.4, 3.6, 5, 7, 9] as const;
/** Streets shorter than this have no room for signs of their own. */
const SHORTEST_STREET = 24;
const NO_PARKING_STEP = 48;
/** No parking signs keep this far from the ends of a street. */
const NO_PARKING_MARGIN = 20;
/** Turns between about 40° and 140° to either side; anything flatter counts as straight on. */
const SIDEWAYS = 0.64;
const STRAIGHT = 0.77;
/** Metres between two measurements along the edge of a car park. */
const CAR_PARK_STEP = 3;
/** Signs of a pedestrian street stand on the first metres of it. */
const PEDESTRIAN_MOUTH = 24;
/** A car park further than this from any street is reached some other way. */
const CAR_PARK_REACH = 25;

interface Site {
  streets: readonly Street[];
  intersections: readonly Intersection[];
  links: readonly Link[];
  approaches: readonly Approach[];
  solids: readonly Ring[];
  /** Lamps, traffic lights, trees and street name posts. */
  poles: readonly Point[];
  streetSigns: readonly StreetSign[];
  carParks: readonly Ring[];
  hasParking: (street: Street) => boolean;
  /** Whether cars pass over a spot. */
  isDriven: (at: Point) => boolean;
}

/** Where along the edge of a street a sign may go. */
interface Kerb {
  line: readonly Point[];
  width: number;
  /** From the start of the line. */
  metres: number;
  /** 1 is the right-hand side along the line, -1 the left. The first side with room wins. */
  sides: readonly number[];
  /** Where the readers look, given the direction of the line. */
  view?: (dir: Point) => Point;
}

const facing = ([x, z]: Point): number => Math.atan2(x, z);
const back = ([x, z]: Point): Point => [-x, -z];
const rightOf = ([x, z]: Point): Point => [-z, x];
const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1];

/** The spot `metres` along a line and the direction there. Undefined past its end. */
function pointAlong(points: readonly Point[], metres: number): { at: Point; dir: Point } | undefined {
  let left = metres;
  for (let index = 1; index < points.length; index += 1) {
    const [[ax, az], [bx, bz]] = [points[index - 1]!, points[index]!];
    const length = Math.hypot(bx - ax, bz - az);
    if (length > 0 && left <= length) {
      const dir: Point = [(bx - ax) / length, (bz - az) / length];
      return { at: [ax + dir[0] * left, az + dir[1] * left], dir };
    }
    left -= length;
  }
  return undefined;
}

const lengthOf = (points: readonly Point[]): number =>
  points.slice(1).reduce((sum, [x, z], index) => sum + Math.hypot(x - points[index]![0], z - points[index]![1]), 0);

/** Which turns the one-way streets of a crossing forbid to someone who arrives there. */
function forbiddenTurns(approach: Approach, links: readonly Link[]): RoadSign | undefined {
  const right = rightOf(approach.dir);
  const open = { left: false, right: false, ahead: false };
  const closed = { left: false, right: false };
  for (const link of links) {
    if (link === approach.link) continue;
    const isFrom = link.from === approach.node;
    const line = isFrom ? link.points : link.points.toReversed();
    const outward = pointAlong(line, 0.01)?.dir;
    if (!outward) continue;
    const sideways = dot(outward, right);
    const mayEnter = !link.street.oneWay || isFrom;
    if (dot(outward, approach.dir) > STRAIGHT) open.ahead ||= mayEnter;
    else if (sideways > SIDEWAYS) (mayEnter ? open : closed).right = true;
    else if (sideways < -SIDEWAYS) (mayEnter ? open : closed).left = true;
  }
  const noLeft = closed.left && !open.left;
  const noRight = closed.right && !open.right;
  if (noLeft && noRight && open.ahead) return RoadSign.StraightOnly;
  if (noLeft) return RoadSign.NoLeftTurn;
  if (noRight) return RoadSign.NoRightTurn;
  return undefined;
}

/**
 * Traffic signs that say what the map says: where cars have to stop, which streets are
 * one-way, where that forbids a turn, where nobody may park, and what is for pedestrians.
 */
export function placeTrafficSigns(site: Site): TrafficSign[] {
  const { streets, intersections, links, approaches, solids, streetSigns, carParks, hasParking } = site;
  const signs: TrafficSign[] = [];
  const fixed = new PointIndex(site.poles, POLE_SPACING);
  const insides = new RingIndex(solids);
  /** Walls are roads without a width, as far as "is anything this close?" goes. */
  const walls = new RoadIndex(solids.map((ring) => ({ paths: [[...ring, ring[0]!]], width: 0 })));
  /** Street name plates, end to end. */
  const plates = streetSigns.flatMap(({ blades, scale }) =>
    blades.map(({ at, rotY }): readonly [Point, Point] => {
      const half = (SIGN_BLADE.width * scale) / 2;
      const [dx, dz] = [Math.cos(rotY) * half, -Math.sin(rotY) * half];
      return [
        [at[0] - dx, at[1] - dz],
        [at[0] + dx, at[1] + dz],
      ];
    }),
  );
  /** Whether a driver in the middle of the street sees the sign past the street name plates, and the plates past it. */
  const isInSight = (at: Point, eye: Point): boolean => {
    const near = plates.filter(([a, b]) => distanceToSegment(at, a, b) < READING_DISTANCE);
    const hidesName = plates.some(
      ([a, b]) =>
        distanceToSegment(at, a, b) < NAME_REACH &&
        [a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const, b].some(
          (spot) => distanceToSegment(at, eye, spot) < SIGHT_CLEARANCE,
        ),
    );
    if (hidesName) return false;
    return SIGHT_STEPS.every((share) => {
      const spot: Point = [eye[0] + (at[0] - eye[0]) * share, eye[1] + (at[1] - eye[1]) * share];
      return !near.some(([a, b]) => distanceToSegment(spot, a, b) < SIGHT_CLEARANCE);
    });
  };
  const isFree = (at: Point): boolean =>
    !fixed.hasWithin(at, POLE_SPACING) &&
    !signs.some((sign) => Math.hypot(sign.at[0] - at[0], sign.at[1] - at[1]) < POLE_SPACING) &&
    !plates.some(([a, b]) => distanceToSegment(at, a, b) < PLATE_SPACING) &&
    !walls.covers(at, WALL_CLEARANCE) &&
    !insides.contains(at) &&
    !site.isDriven(at);

  /** Puts up a sign beside a line for people who look along `view`, `metres` along it or a little further. */
  const putUp = (kinds: RoadSign[], { line, width, metres, sides, view = (dir) => dir }: Kerb): void => {
    const last = lengthOf(line) * 0.9;
    let hidden: TrafficSign | undefined;
    for (const side of sides) {
      for (const fromKerb of FROM_KERB) {
        for (const shift of SHIFTS) {
          const spot = metres + shift <= last ? pointAlong(line, metres + shift) : undefined;
          if (!spot) break;
          const out = side * (width / 2 + fromKerb);
          const right = rightOf(spot.dir);
          const at: Point = [spot.at[0] + right[0] * out, spot.at[1] + right[1] * out];
          if (!isFree(at)) continue;
          const ahead = view(spot.dir);
          const sign = { at, rotY: facing(back(ahead)), kinds };
          const eye: Point = [spot.at[0] - ahead[0] * READING_DISTANCE, spot.at[1] - ahead[1] * READING_DISTANCE];
          if (isInSight(at, eye)) {
            signs.push(sign);
            return;
          }
          hidden ??= sign;
        }
      }
    }
    // Better behind a street name than not at all: it comes into sight closer by.
    if (hidden) signs.push(hidden);
  };

  const linksAt = new Map<string, Link[]>();
  const widestAt = new Map<string, number>();
  for (const link of links) {
    for (const node of new Set([link.from, link.to])) {
      linksAt.set(node, [...(linksAt.get(node) ?? []), link]);
      widestAt.set(node, Math.max(widestAt.get(node) ?? 0, link.street.width));
    }
  }
  const isCrossing = (node: string): boolean => new Set(linksAt.get(node)!.map(({ street }) => street.key)).size > 1;

  for (const approach of approaches) {
    const { link, node, hasStop } = approach;
    if (!isCrossing(node) || lengthOf(link.points) < SHORTEST_STREET) continue;
    const turn = forbiddenTurns(approach, linksAt.get(node)!);
    const kinds = [...(hasStop ? [RoadSign.Stop] : []), ...(turn ? [turn] : [])];
    if (kinds.length === 0) continue;
    putUp(kinds, {
      // Measured backwards from the crossing, so the right-hand side of the driver is on the left.
      line: link.to === node ? link.points.toReversed() : link.points,
      sides: [-1, 1],
      view: back,
      width: link.street.width,
      metres: widestAt.get(node)! / 2 + STOP_BACK - 1.2,
    });
  }

  for (const { street, points, from, to } of links) {
    const { width, oneWay } = street;
    const length = lengthOf(points);
    if (length < SHORTEST_STREET) continue;
    const mouth = (node: string): number => widestAt.get(node)! / 2 + MOUTH;
    if (oneWay && isCrossing(from)) {
      putUp([RoadSign.OneWay], { line: points, width, metres: mouth(from), sides: [1, -1] });
    }
    if (oneWay && isCrossing(to)) {
      putUp([RoadSign.NoEntry], { line: points.toReversed(), width, metres: mouth(to), sides: [1, -1] });
    }
    // One-way streets have their parked cars on the right. Two-way ones have them on both sides or on none.
    if (!oneWay && hasParking(street)) continue;
    for (const line of oneWay ? [points] : [points, points.toReversed()]) {
      for (let metres = NO_PARKING_MARGIN; metres < length - NO_PARKING_MARGIN; metres += NO_PARKING_STEP) {
        putUp([RoadSign.NoParking], { line, width, metres, sides: [oneWay ? -1 : 1] });
      }
    }
  }

  for (const { at, arms } of intersections) {
    const roads = arms.map((arm) => ({ ...arm, ...streets[arm.street]! }));
    const asphalt = roads.filter(({ surface }) => surface === StreetSurface.Asphalt);
    if (asphalt.length === 0) continue;
    for (const { dir, width, surface } of roads) {
      if (surface !== StreetSurface.Pedestrian) continue;
      const line: Point[] = [at, [at[0] + dir[0] * PEDESTRIAN_MOUTH, at[1] + dir[1] * PEDESTRIAN_MOUTH]];
      const metres = Math.max(...asphalt.map((road) => road.width)) / 2 + MOUTH;
      putUp([RoadSign.Pedestrians], { line, width, metres, sides: [1, -1] });
    }
  }

  for (const outline of carParks) {
    const sign = signCarPark(outline, links, isFree);
    if (sign) signs.push(sign);
  }
  return signs;
}

/** On the edge of the car park that is nearest to a street, for the drivers who have it on their right. */
function signCarPark(outline: Ring, links: readonly Link[], isFree: (at: Point) => boolean): TrafficSign | undefined {
  let best: { at: Point; dir: Point; distance: number } | undefined;
  const edge = [...outline, outline[0]!];
  for (let metres = 0; metres < lengthOf(edge); metres += CAR_PARK_STEP) {
    const spot = pointAlong(edge, metres);
    if (!spot) continue;
    const { at } = spot;
    for (const { points, street } of links) {
      for (let index = 1; index < points.length; index += 1) {
        const [a, b] = [points[index - 1]!, points[index]!];
        const nearest = nearestOnSegment(at, a, b);
        const [dx, dz] = [at[0] - nearest[0], at[1] - nearest[1]];
        const distance = Math.hypot(dx, dz);
        if (distance < street.width / 2 + 0.2 || distance > (best?.distance ?? CAR_PARK_REACH) || !isFree(at)) continue;
        const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const along: Point = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
        const isOnRight = dot([dx, dz], rightOf(along)) > 0;
        best = { at, distance, dir: isOnRight || street.oneWay ? along : back(along) };
      }
    }
  }
  return best && { at: best.at, rotY: facing(back(best.dir)), kinds: [RoadSign.CarPark] };
}
