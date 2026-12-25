import {
  CAR_SIZE,
  RIDER_RADIUS,
  type Lane,
  type ParkedCar,
  type Point,
  type StreetLamp,
  type Tree,
} from '@deliveras/shared';
import { simplify } from './osm-map.ts';
import { distanceBetween, type RingIndex, type Segment } from './planar.ts';

/** Riders meet cars in streets of any width. These rules make sure that there is always a way past. */
const CAR = { half: CAR_SIZE.width / 2, reach: CAR_SIZE.length / 2 } as const;
/** From the middle of a car to a wall: beside a scooter that squeezes past, and on the other side. */
const TO_WALL = { withScooter: CAR.half + RIDER_RADIUS * 2 + 0.15, alone: CAR.half + 0.25 } as const;
/** Metres between measurements along a lane and across it. */
const STEP = { along: 2, across: 0.1 } as const;
/** How far to the side a lane may move to get out of a wall. */
const MOST_SHIFT = 5;
/** Metres a car drifts sideways per metre of road. */
const DRIFT = 0.12;
/** Points of a lane that stray less than this from a straight line are left out. */
const LANE_DETAIL = 0.05;

interface Sample {
  at: Point;
  dir: Point;
}

/** Points every `STEP.along` metres, corners included. */
function sample(line: readonly Point[]): Sample[] {
  const samples = line.slice(1).flatMap((to, index): Sample[] => {
    const from = line[index]!;
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const dir: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    const steps = Math.max(1, Math.round(length / STEP.along));
    return Array.from({ length: steps }, (_, step) => ({
      at: along({ at: from, dir }, (length * step) / steps, 0),
      dir,
    }));
  });
  return [...samples, { at: line.at(-1)!, dir: samples.at(-1)!.dir }];
}

/** The spot this far ahead and to the right of a sample. */
const along = ({ at, dir }: Sample, ahead: number, right: number): Point => [
  at[0] + dir[0] * ahead - dir[1] * right,
  at[1] + dir[1] * ahead + dir[0] * right,
];

/** Where the middle of a car may be, to the right of the lane, or undefined where it fills the street. */
function shiftAt(spot: Sample, walls: RingIndex): number | undefined {
  const isOpen = (right: number): boolean =>
    [-CAR.reach, 0, CAR.reach].every((ahead) => !walls.contains(along(spot, ahead, right)));
  let best: number | undefined;
  let start: number | undefined;
  const steps = Math.round(MOST_SHIFT / STEP.across);
  for (let step = -steps; step <= steps + 1; step += 1) {
    const right = step * STEP.across;
    if (step <= steps && isOpen(right)) {
      start ??= right;
      continue;
    }
    if (start === undefined) continue;
    // Open from `start` to `end`: the scooter goes past on either side.
    const end = right - STEP.across;
    for (const [least, most] of [
      [start + TO_WALL.withScooter, end - TO_WALL.alone],
      [start + TO_WALL.alone, end - TO_WALL.withScooter],
    ] as const) {
      if (least > most) continue;
      const shift = Math.min(most, Math.max(least, 0));
      if (best === undefined || Math.abs(shift) < Math.abs(best)) best = shift;
    }
    start = undefined;
  }
  return best;
}

/**
 * Moves a lane sideways where walls leave no room for a scooter beside a car, or stand in the
 * way. Undefined for streets that are too narrow for both: no cars go there.
 */
export function fitLane(line: readonly Point[], walls: RingIndex): Point[] | undefined {
  const samples = sample(line);
  const shifts = samples.map((spot) => shiftAt(spot, walls));
  if (!shifts.every((shift) => shift !== undefined)) return undefined;
  // Cars start to move over in time: widen every shift to both sides, right and left on their own.
  const spread = (sign: 1 | -1): number[] => {
    const wanted = shifts.map((shift) => Math.max(0, shift * sign));
    const forwards = wanted.map((_, index) => index);
    for (const order of [forwards, forwards.toReversed()]) {
      for (const [turn, index] of order.entries()) {
        const before = order[turn - 1] ?? index;
        const [[ax, az], [bx, bz]] = [samples[before]!.at, samples[index]!.at];
        wanted[index] = Math.max(wanted[index]!, wanted[before]! - DRIFT * Math.hypot(bx - ax, bz - az));
      }
    }
    return wanted;
  };
  const [right, left] = [spread(1), spread(-1)];
  return simplify(
    samples.map((spot, index) => along(spot, 0, right[index]! - left[index]!)),
    LANE_DETAIL,
  );
}

/** What stands along the streets and can be left out. */
export interface Roadside {
  cars: ParkedCar[];
  trees: Tree[];
  lamps: StreetLamp[];
}
/** What it costs to leave something out. */
const PRICE = { car: 1, tree: 1.5, lamp: 3 } as const;
/** Thickness, as distance from the middle line. */
const RADIUS = { trunk: 0.45, pole: 0.15 } as const;
/** Sideways positions where a scooter goes past, from the middle of the car. */
const PASSING = { nearest: CAR.half + RIDER_RADIUS + 0.1, furthest: 4.2, step: 0.2 } as const;

interface Obstacle {
  item: ParkedCar | Tree | StreetLamp | Point;
  line: Segment;
  radius: number;
  price: number;
}

function toObstacles({ cars, trees, lamps }: Roadside, fixed: readonly Point[]): Obstacle[] {
  const post = (item: Obstacle['item'], at: Point, radius: number, price: number): Obstacle => ({
    item,
    line: [at, at],
    radius,
    price,
  });
  return [
    ...cars.map((item): Obstacle => {
      const { at, rotY } = item;
      const [dx, dz] = [Math.sin(rotY) * CAR.reach, Math.cos(rotY) * CAR.reach];
      return {
        item,
        line: [
          [at[0] - dx, at[1] - dz],
          [at[0] + dx, at[1] + dz],
        ],
        radius: CAR.half,
        price: PRICE.car,
      };
    }),
    ...trees.map((tree) => post(tree, tree.at, RADIUS.trunk, PRICE.tree)),
    ...lamps.map((lamp) => post(lamp, lamp.at, RADIUS.pole, PRICE.lamp)),
    ...fixed.map((at) => post(at, at, RADIUS.pole, Infinity)),
  ];
}

/**
 * Leaves out as little as possible so that a scooter gets past a car that stands anywhere on
 * its lane, on one side or the other. `fixed` are poles that have to stay.
 */
export function keepPassable(
  lanes: ReadonlyArray<Pick<Lane, 'points'>>,
  walls: RingIndex,
  roadside: Roadside,
  fixed: readonly Point[],
): Roadside {
  const obstacles = toObstacles(roadside, fixed);
  const gone = new Set<Obstacle['item']>();
  const length = CAR.reach + RIDER_RADIUS;
  const view = PASSING.furthest + length + CAR.reach;
  const rights = Array.from(
    { length: Math.floor((PASSING.furthest - PASSING.nearest) / PASSING.step) + 1 },
    (_, index) => PASSING.nearest + index * PASSING.step,
  ).flatMap((right) => [-right, right]);

  for (const spot of lanes.flatMap(({ points }) => sample(points))) {
    const near = obstacles.filter(
      ({ item, line: [[x, z]] }) =>
        Math.abs(x - spot.at[0]) < view && Math.abs(z - spot.at[1]) < view && !gone.has(item),
    );
    if (near.length === 0) continue;
    let best: { inTheWay: Obstacle[]; price: number } | undefined;
    for (const right of rights) {
      const path: Segment = [along(spot, -length, right), along(spot, length, right)];
      const inTheWay = near.filter(({ line, radius }) => distanceBetween(path, line) < radius + RIDER_RADIUS);
      const price = inTheWay.reduce((sum, obstacle) => sum + obstacle.price, 0);
      if (best && best.price <= price) continue;
      if (isOpenPath(spot, right, length, walls)) best = { inTheWay, price };
      if (best?.price === 0) break;
    }
    if (best && best.price < Infinity) for (const { item } of best.inTheWay) gone.add(item);
  }
  return {
    cars: roadside.cars.filter((car) => !gone.has(car)),
    trees: roadside.trees.filter((tree) => !gone.has(tree)),
    lamps: roadside.lamps.filter((lamp) => !gone.has(lamp)),
  };
}

/** Whether a scooter can ride along here without touching a wall. */
function isOpenPath(spot: Sample, right: number, length: number, walls: RingIndex): boolean {
  for (let ahead = -length; ahead <= length; ahead += RIDER_RADIUS / 2) {
    for (const side of [-RIDER_RADIUS, 0, RIDER_RADIUS]) {
      if (walls.contains(along(spot, ahead, right + side))) return false;
    }
  }
  return true;
}
