import { CAR_AXLE } from './constants.js';
import type { Point } from './geometry.js';

/**
 * Where cars drive. The server moves them along these lines and the city builder checks that
 * they fit between the walls, so both have to agree to the centimetre.
 */
export interface Track {
  points: readonly Point[];
  /** Distance from the start to each point. */
  at: readonly number[];
  length: number;
}

export interface TrackSpot {
  at: Point;
  /** Unit vector along the track. */
  dir: Point;
}

/** A car on the road: the middle of its rear axle, and the way it points. */
export interface CarStance {
  rear: Point;
  dir: Point;
}

const CURVE_STEPS = 24;
/** How far a turn keeps to its old and its new direction, as a share of the distance across. */
export const USUAL_SWING = 0.42;

export function toTrack(points: readonly Point[]): Track {
  const at = [0];
  for (let index = 1; index < points.length; index += 1) {
    const [ax, az] = points[index - 1]!;
    const [bx, bz] = points[index]!;
    at.push(at[index - 1]! + Math.hypot(bx - ax, bz - az));
  }
  return { points, at, length: at.at(-1)! };
}

/** The spot this far along. Before the start and past the end the track goes straight on. */
export function locate({ points, at }: Track, along: number): TrackSpot {
  let index = 1;
  while (index < points.length - 1 && at[index]! < along) index += 1;
  const [ax, az] = points[index - 1]!;
  const [bx, bz] = points[index]!;
  const length = at[index]! - at[index - 1]! || 1;
  const share = (along - at[index - 1]!) / length;
  return {
    at: [ax + (bx - ax) * share, az + (bz - az) * share],
    dir: [(bx - ax) / length, (bz - az) / length],
  };
}

/** A smooth curve from the end of one lane to the start of another. More swing keeps further from the inner corner. */
export function crossingBetween(from: Track, to: Track, swing = USUAL_SWING): Track {
  const [start, end] = [locate(from, from.length), locate(to, 0)];
  const reach = Math.hypot(end.at[0] - start.at[0], end.at[1] - start.at[1]) * swing;
  const c1: Point = [start.at[0] + start.dir[0] * reach, start.at[1] + start.dir[1] * reach];
  const c2: Point = [end.at[0] - end.dir[0] * reach, end.at[1] - end.dir[1] * reach];
  return toTrack(
    Array.from({ length: CURVE_STEPS + 1 }, (_, step): Point => {
      const t = step / CURVE_STEPS;
      const weights = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t * t, t ** 3] as const;
      const mix = (axis: 0 | 1): number =>
        weights[0] * start.at[axis] + weights[1] * c1[axis] + weights[2] * c2[axis] + weights[3] * end.at[axis];
      return [mix(0), mix(1)];
    }),
  );
}

export const stanceAt = ({ at, dir }: TrackSpot): CarStance => ({
  rear: [at[0] - dir[0] * CAR_AXLE, at[1] - dir[1] * CAR_AXLE],
  dir,
});

export const middleOf = ({ rear, dir }: CarStance): Point => [rear[0] + dir[0] * CAR_AXLE, rear[1] + dir[1] * CAR_AXLE];

/**
 * The front wheels go to `front` and pull the rear ones after them, so nothing slides sideways
 * in a bend. Exact for small steps.
 */
export function pullTo({ rear }: CarStance, front: Point): CarStance {
  const [dx, dz] = [front[0] - rear[0], front[1] - rear[1]];
  const length = Math.hypot(dx, dz);
  const dir: Point = [dx / length, dz / length];
  return { rear: [front[0] - dir[0] * CAR_AXLE * 2, front[1] - dir[1] * CAR_AXLE * 2], dir };
}
