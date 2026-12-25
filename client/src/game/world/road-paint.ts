import { StreetSurface, type Point, type Street, type WorldData } from '@deliveras/shared';
import type { BufferGeometry } from 'three';
import { QuadMesh } from './quad-mesh.ts';
import { distanceToRoad, ROAD_DEPTH, type RoadField } from './road-field.ts';

const PAINT_HEIGHT = -ROAD_DEPTH + 0.012;

const ZEBRA = { length: 2.8, bar: 0.5, gap: 0.5, clearance: 1.1 } as const;
const STOP_LINE = 0.4;
const DASH = { length: 3, gap: 4.5, width: 0.13, minStreetWidth: 9, clearance: 11 } as const;
/** Quieter crossings have no zebra, as in the real city. */
const ZEBRA_MIN_WIDTH = 6;

/** A strip that starts `start` metres after `from` along `dir`, shifted `side` metres to the right. */
function addStrip(
  mesh: QuadMesh,
  from: Point,
  [dx, dz]: Point,
  start: number,
  length: number,
  width: number,
  side: number,
): void {
  const corner = (along: number, across: number): Point => [
    from[0] + dx * along - dz * across,
    from[1] + dz * along + dx * across,
  ];
  const [left, right] = [side - width / 2, side + width / 2];
  mesh.ground(
    corner(start, left),
    corner(start, right),
    corner(start + length, right),
    corner(start + length, left),
    PAINT_HEIGHT,
  );
}

const BAY = { width: 2.5, length: 4.8, line: 0.1 } as const;

/** Zebra crossings, stop lines, lane dashes and parking bays. */
export function buildRoadPaint(
  { streets, intersections, lanes, bays }: Pick<WorldData, 'streets' | 'intersections' | 'lanes' | 'bays'>,
  field: RoadField,
): BufferGeometry {
  const mesh = new QuadMesh();
  const isRoad = ({ surface }: Street): boolean => surface === StreetSurface.Asphalt;
  /** Marks that would run onto a pavement are left out. */
  const isOnRoad = (from: Point, [dx, dz]: Point, along: number, across: number): boolean =>
    distanceToRoad(field, from[0] + dx * along - dz * across, from[1] + dz * along + dx * across) < -0.15;

  for (const { at, arms } of intersections) {
    const roads = arms.filter((arm) => isRoad(streets[arm.street]!));
    for (const { street: index, dir } of roads) {
      const street = streets[index]!;
      const others = roads.filter((arm) => streets[arm.street]!.key !== street.key);
      if (others.length === 0 || street.width < ZEBRA_MIN_WIDTH) continue;
      const start = Math.max(...others.map((arm) => streets[arm.street]!.width / 2)) + ZEBRA.clearance;
      const step = ZEBRA.bar + ZEBRA.gap;
      const bars = Math.floor((street.width - 0.8) / step);
      for (let bar = 0; bar < bars; bar += 1) {
        const across = (bar - (bars - 1) / 2) * step;
        if (!isOnRoad(at, dir, start, across) || !isOnRoad(at, dir, start + ZEBRA.length, across)) continue;
        addStrip(mesh, at, dir, start, ZEBRA.length, ZEBRA.bar, across);
      }
    }
  }
  for (const { points, signal } of lanes) {
    if (signal === null) continue;
    const [before, end] = [points.at(-2)!, points.at(-1)!];
    const length = Math.hypot(end[0] - before[0], end[1] - before[1]) || 1;
    const dir: Point = [(end[0] - before[0]) / length, (end[1] - before[1]) / length];
    for (let across = -5; across < 5; across += 0.25) {
      if (isOnRoad(end, dir, 0.6, across + 0.125)) addStrip(mesh, end, dir, 0.4, STOP_LINE, 0.25, across + 0.125);
    }
  }
  for (const street of streets) {
    if (!isRoad(street) || street.width < DASH.minStreetWidth) continue;
    for (const path of street.paths) {
      for (let index = 1; index < path.length; index += 1) {
        const [from, to] = [path[index - 1]!, path[index]!];
        const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
        const dir: Point = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
        for (let at = DASH.clearance; at + DASH.length < length - DASH.clearance; at += DASH.length + DASH.gap) {
          addStrip(mesh, from, dir, at, DASH.length, DASH.width, 0);
        }
      }
    }
  }
  // Neighbouring bays share a line.
  const drawn = new Set<string>();
  for (const { at, rotY } of bays) {
    const dir: Point = [Math.sin(rotY), Math.cos(rotY)];
    for (const side of [-BAY.width / 2, BAY.width / 2]) {
      const middle: Point = [at[0] - dir[1] * side, at[1] + dir[0] * side];
      const key = middle.map(Math.round).join();
      if (drawn.has(key)) continue;
      drawn.add(key);
      addStrip(mesh, middle, dir, -BAY.length / 2, BAY.length, BAY.line, 0);
    }
  }
  return mesh.build();
}
