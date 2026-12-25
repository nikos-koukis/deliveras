import { StreetSurface, type Byway, type Point } from '@deliveras/shared';
import type { RingIndex } from './planar.ts';

/** Room for people on each side. Old streets have hardly more. */
const PAVEMENT = 1.3;
const NARROWEST: Readonly<Record<StreetSurface, number>> = {
  [StreetSurface.Asphalt]: 5,
  [StreetSurface.Pedestrian]: 3.4,
};
/** Metres between measurements along a street, and between probes across it. */
const STEP = 5;
const PROBE = 0.25;
/** Without a wall this close on both sides there is no gap to measure. */
const REACH = 14;
/** A few gaps in the houses say little about a whole street. */
const MIN_SAMPLES = 4;

/**
 * Map widths are guesses by road class. Where houses line both sides, the space between them
 * says what really fits, so every street keeps its pavements.
 */
export function fitWidth({ surface, width, paths }: Byway, buildings: RingIndex): number {
  const gaps: number[] = [];
  for (const path of paths) {
    for (let index = 1; index < path.length; index += 1) {
      const [[ax, az], [bx, bz]] = [path[index - 1]!, path[index]!];
      const length = Math.hypot(bx - ax, bz - az);
      const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
      const wallAt = ([x, z]: Point, side: 1 | -1): number => {
        for (let out = PROBE; out < REACH; out += PROBE) {
          if (buildings.contains([x - dz * out * side, z + dx * out * side])) return out;
        }
        return Infinity;
      };
      for (let along = STEP / 2; along < length; along += STEP) {
        const at: Point = [ax + dx * along, az + dz * along];
        const gap = wallAt(at, 1) + wallAt(at, -1);
        if (Number.isFinite(gap)) gaps.push(gap);
      }
    }
  }
  if (gaps.length < MIN_SAMPLES) return width;
  const median = gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]!;
  const fitting = Math.max(NARROWEST[surface], median - PAVEMENT * 2);
  return Math.round(Math.min(width, fitting) * 10) / 10;
}
