import {
  CAR_AXLE,
  CAR_SIZE,
  crossingBetween,
  locate,
  middleOf,
  pullTo,
  stanceAt,
  toTrack,
  USUAL_SWING,
  type CarStance,
  type Lane,
  type Point,
  type Track,
} from '@deliveras/shared';
import type { RingIndex, RoadIndex } from './planar.ts';

const CAR = { half: CAR_SIZE.width / 2, reach: CAR_SIZE.length / 2 } as const;
/** Metres between two looks at a car on its way. */
const STEP = 0.4;
/** A turn starts this far before the end of a lane, and ends this far into the next one, where the car is straight again. */
const TURN = { before: 1, after: 8 } as const;
/** Cars keep this far from walls when they turn. */
const WALL_CLEARANCE = 0.1;
/** Between a car and anything that stands beside its way. */
const POST_CLEARANCE = 0.25;

/** What drivers try to get round a tight corner, the usual way first. */
const SWINGS = [USUAL_SWING, 0.48, 0.55, 0.62, 0.7, 0.78, 0.85, 1] as const;

/** Every stance of a car whose front wheels follow `track` from one spot to another. */
function drive(track: Track, from: number, to: number): CarStance[] {
  const stances: CarStance[] = [];
  let stance = stanceAt(locate(track, from - CAR_AXLE));
  for (let along = from; along <= to; along += STEP) {
    stance = pullTo(stance, locate(track, along).at);
    stances.push(stance);
  }
  return stances;
}

function driveTurn(from: readonly Point[], to: readonly Point[], swing?: number): CarStance[] {
  const [before, after] = [toTrack(from), toTrack(to)];
  const crossing = crossingBetween(before, after, swing);
  // The curve ends where the next lane starts: the same point twice would have no direction.
  const whole = toTrack([...from, ...crossing.points.slice(1, -1), ...to]);
  return drive(
    whole,
    before.length - TURN.before,
    before.length + crossing.length + Math.min(TURN.after, after.length),
  );
}

/** The spot this far ahead and to the right of the middle of a car. */
function besideCar(stance: CarStance, ahead: number, right: number): Point {
  const [x, z] = middleOf(stance);
  const [dx, dz] = stance.dir;
  return [x + dx * ahead - dz * right, z + dz * ahead + dx * right];
}

/** Points round a car, with some space to spare. */
const outline = (clearance: number): Array<readonly [ahead: number, right: number]> =>
  [-1, -0.5, 0, 0.5, 1].flatMap((ahead) =>
    [-1, 1].map((right) => [ahead * (CAR.reach + clearance), right * (CAR.half + clearance)] as const),
  );
const BODY = outline(WALL_CLEARANCE);
/** The wheels stay on the road when the sides of the car do, which are only a hand's breadth further out. */
const SIDES = outline(0);

/**
 * How far a car swings out to get from one lane into another: the least that keeps it off the
 * pavement, or nearly. Undefined if it cannot get round without touching a wall.
 */
export function swingFor(
  from: readonly Point[],
  to: readonly Point[],
  walls: RingIndex,
  roads: RoadIndex,
): number | undefined {
  let best: { swing: number; onPavement: number } | undefined;
  for (const swing of SWINGS) {
    const stances = driveTurn(from, to, swing);
    const touches = stances.some((stance) =>
      BODY.some(([ahead, right]) => walls.contains(besideCar(stance, ahead, right))),
    );
    if (touches) continue;
    const onPavement = stances.reduce(
      (sum, stance) => sum + SIDES.filter(([ahead, right]) => !roads.covers(besideCar(stance, ahead, right), 0)).length,
      0,
    );
    if (!best || onPavement < best.onPavement) best = { swing, onPavement };
    if (onPavement === 0) break;
  }
  return best?.swing;
}

/** Everywhere the bodies of moving cars pass, along the lanes and through the turns. Nothing may stand there. */
export class DrivenArea {
  private readonly cells = new Map<string, CarStance[]>();
  /** Further than any corner of a car from its middle, so looking at the cells around is enough. */
  private static readonly CELL = 4;

  constructor(lanes: ReadonlyArray<Pick<Lane, 'points' | 'next' | 'swing'>>) {
    for (const { points, next, swing } of lanes) {
      const track = toTrack(points);
      const turns = next.flatMap((to) => driveTurn(points, lanes[to]!.points, swing?.[to]));
      for (const stance of [...drive(track, CAR_AXLE, track.length), ...turns]) {
        const [x, z] = middleOf(stance);
        const key = this.keyOf(x, z);
        const cell = this.cells.get(key);
        if (cell) cell.push(stance);
        else this.cells.set(key, [stance]);
      }
    }
  }

  covers([x, z]: Point): boolean {
    const { CELL } = DrivenArea;
    for (const dx of [-CELL, 0, CELL]) {
      for (const dz of [-CELL, 0, CELL]) {
        const isHit = this.cells.get(this.keyOf(x + dx, z + dz))?.some((stance) => {
          const [middleX, middleZ] = middleOf(stance);
          const [ahead, right] = [x - middleX, z - middleZ];
          const { dir } = stance;
          return (
            Math.abs(ahead * dir[0] + right * dir[1]) < CAR.reach + POST_CLEARANCE &&
            Math.abs(right * dir[0] - ahead * dir[1]) < CAR.half + POST_CLEARANCE
          );
        });
        if (isHit) return true;
      }
    }
    return false;
  }

  private keyOf(x: number, z: number): string {
    return `${Math.floor(x / DrivenArea.CELL)}:${Math.floor(z / DrivenArea.CELL)}`;
  }
}
