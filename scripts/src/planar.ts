import type { Point, Rect, Street } from '@deliveras/shared';

export type Ring = readonly Point[];

/** Ray casting; points exactly on the edge may go either way. */
export function isInsideRing([x, z]: Point, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, zi] = ring[i]!;
    const [xj, zj] = ring[j]!;
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function nearestOnSegment([px, pz]: Point, [ax, az]: Point, [bx, bz]: Point): Point {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSquared = dx * dx + dz * dz;
  const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * dx + (pz - az) * dz) / lengthSquared));
  return [ax + t * dx, az + t * dz];
}

export function distanceToSegment(point: Point, a: Point, b: Point): number {
  const [x, z] = nearestOnSegment(point, a, b);
  return Math.hypot(point[0] - x, point[1] - z);
}

export type Segment = readonly [Point, Point];

/** Which side of the line from p to q a point is on. */
function sideOf(p: Point, q: Point, r: Point): number {
  return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
}

/** 0 when the two lines cross, otherwise the smallest distance between them. */
export function distanceBetween([a, b]: Segment, [c, d]: Segment): number {
  if (sideOf(a, b, c) * sideOf(a, b, d) < 0 && sideOf(c, d, a) * sideOf(c, d, b) < 0) return 0;
  return Math.min(
    distanceToSegment(a, c, d),
    distanceToSegment(b, c, d),
    distanceToSegment(c, a, b),
    distanceToSegment(d, a, b),
  );
}

/** How many points stand in for a corner. */
const CORNER_STEPS = 6;
/** Bends flatter than this (cosine) are left alone. */
const FLAT = 0.97;
/** Of the way to the next corner. Less than half, so two curves never start at the same point. */
const MOST_ROUNDED = 0.45;

/** Turns the corners of a line into curves that start and end `reach` metres away, or less where it bends again. */
export function roundCorners(line: readonly Point[], reach: number): Point[] {
  return line.flatMap((corner, index): Point[] => {
    const [before, after] = [line[index - 1], line[index + 1]];
    if (!before || !after) return [corner];
    const [ax, az] = [before[0] - corner[0], before[1] - corner[1]];
    const [bx, bz] = [after[0] - corner[0], after[1] - corner[1]];
    const [toBefore, toAfter] = [Math.hypot(ax, az), Math.hypot(bx, bz)];
    if (-(ax * bx + az * bz) > FLAT * toBefore * toAfter) return [corner];
    const [a, b] = [Math.min(MOST_ROUNDED, reach / toBefore), Math.min(MOST_ROUNDED, reach / toAfter)];
    return Array.from({ length: CORNER_STEPS + 1 }, (_, step) => {
      const t = step / CORNER_STEPS;
      const [w0, w2] = [(1 - t) ** 2 * a, t ** 2 * b];
      return [corner[0] + ax * w0 + bx * w2, corner[1] + az * w0 + bz * w2];
    });
  });
}

export function distanceToRing(point: Point, ring: Ring): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i += 1) {
    best = Math.min(best, distanceToSegment(point, ring[i]!, ring[(i + 1) % ring.length]!));
  }
  return best;
}

/**
 * Twice the signed area. Positive means the ring runs clockwise when the map is drawn
 * with the sea (-z) at the top, which is the winding every footprint uses.
 */
export function signedArea(ring: Ring): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i += 1) {
    const [ax, az] = ring[i]!;
    const [bx, bz] = ring[(i + 1) % ring.length]!;
    sum += ax * bz - bx * az;
  }
  return sum;
}

/** Outward unit normal of edge `index` of a clockwise ring. */
export function edgeNormal(ring: Ring, index: number): Point {
  const [ax, az] = ring[index]!;
  const [bx, bz] = ring[(index + 1) % ring.length]!;
  const length = Math.hypot(bx - ax, bz - az) || 1;
  return [(bz - az) / length, -(bx - ax) / length];
}

/** Uniform grid over points, so "anything near here?" does not scan the whole city. */
export class PointIndex {
  private readonly cells = new Map<string, Point[]>();
  private readonly cellSize: number;

  constructor(points: readonly Point[], cellSize: number) {
    this.cellSize = cellSize;
    for (const point of points) {
      const key = this.keyOf(point[0], point[1]);
      const cell = this.cells.get(key);
      if (cell) cell.push(point);
      else this.cells.set(key, [point]);
    }
  }

  /** `radius` must not exceed the cell size. */
  hasWithin([x, z]: Point, radius: number): boolean {
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const cell = this.cells.get(this.keyOf(x + dx * this.cellSize, z + dz * this.cellSize));
        if (cell?.some((point) => Math.hypot(point[0] - x, point[1] - z) < radius)) return true;
      }
    }
    return false;
  }

  private keyOf(x: number, z: number): string {
    return `${Math.floor(x / this.cellSize)}:${Math.floor(z / this.cellSize)}`;
  }
}

/** Uniform grid over roads, for "is this spot on a road?". */
export class RoadIndex {
  private readonly cells = new Map<string, Array<readonly [a: Point, b: Point, half: number]>>();
  private static readonly CELL = 25;
  /** No road is wider than this, so a segment is found from every cell it can cover. */
  private static readonly REACH = 12;

  constructor(roads: ReadonlyArray<Pick<Street, 'paths' | 'width'>>) {
    const { CELL, REACH } = RoadIndex;
    for (const { paths, width } of roads) {
      for (const path of paths) {
        for (let index = 1; index < path.length; index += 1) {
          const [a, b] = [path[index - 1]!, path[index]!];
          for (
            let x = Math.floor((Math.min(a[0], b[0]) - REACH) / CELL);
            x * CELL <= Math.max(a[0], b[0]) + REACH;
            x += 1
          ) {
            for (
              let z = Math.floor((Math.min(a[1], b[1]) - REACH) / CELL);
              z * CELL <= Math.max(a[1], b[1]) + REACH;
              z += 1
            ) {
              const key = `${x}:${z}`;
              const cell = this.cells.get(key);
              if (cell) cell.push([a, b, width / 2]);
              else this.cells.set(key, [[a, b, width / 2]]);
            }
          }
        }
      }
    }
  }

  /** Whether the spot is on a road or within `margin` metres of its kerb. */
  covers(spot: Point, margin: number): boolean {
    const { CELL } = RoadIndex;
    const cell = this.cells.get(`${Math.floor(spot[0] / CELL)}:${Math.floor(spot[1] / CELL)}`);
    return cell?.some(([a, b, half]) => distanceToSegment(spot, a, b) < half + margin) ?? false;
  }
}

/** Uniform grid over polygons, for "is this point inside another building?". */
export class RingIndex {
  private readonly cells = new Map<string, Ring[]>();
  private static readonly CELL = 25;

  constructor(rings: readonly Ring[]) {
    const { CELL } = RingIndex;
    for (const ring of rings) {
      const xs = ring.map(([x]) => Math.floor(x / CELL));
      const zs = ring.map(([, z]) => Math.floor(z / CELL));
      for (let x = Math.min(...xs); x <= Math.max(...xs); x += 1) {
        for (let z = Math.min(...zs); z <= Math.max(...zs); z += 1) {
          const key = `${x}:${z}`;
          const cell = this.cells.get(key);
          if (cell) cell.push(ring);
          else this.cells.set(key, [ring]);
        }
      }
    }
  }

  /** True when any ring other than `except` contains the point. */
  contains(point: Point, except?: Ring): boolean {
    const { CELL } = RingIndex;
    const cell = this.cells.get(`${Math.floor(point[0] / CELL)}:${Math.floor(point[1] / CELL)}`);
    return cell?.some((ring) => ring !== except && isInsideRing(point, ring)) ?? false;
  }
}

/** The parts of a line inside a rectangle. Points that are inside keep their exact coordinates. */
export function clipPath(path: readonly Point[], { minX, maxX, minZ, maxZ }: Rect): Point[][] {
  const pieces: Point[][] = [];
  let piece: Point[] = [];
  const finish = (): void => {
    if (piece.length > 1) pieces.push(piece);
    piece = [];
  };
  for (let index = 1; index < path.length; index += 1) {
    const [a, b] = [path[index - 1]!, path[index]!];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    // Liang–Barsky: the share of the segment that is inside every border.
    let [enter, leave] = [0, 1];
    for (const [step, room] of [
      [-dx, a[0] - minX],
      [dx, maxX - a[0]],
      [-dz, a[1] - minZ],
      [dz, maxZ - a[1]],
    ] as const) {
      if (step === 0 && room < 0) leave = -1;
      else if (step < 0) enter = Math.max(enter, room / step);
      else if (step > 0) leave = Math.min(leave, room / step);
    }
    if (enter >= leave) {
      finish();
      continue;
    }
    if (piece.length === 0) piece.push(enter === 0 ? a : [a[0] + dx * enter, a[1] + dz * enter]);
    piece.push(leave === 1 ? b : [a[0] + dx * leave, a[1] + dz * leave]);
    if (leave < 1) finish();
  }
  finish();
  return pieces;
}

/** Edges within about 5° of each other count as the same direction. */
const PARALLEL = 0.09;

/** The rectangle round a ring that lines up with most of its walls. `along` is the direction of its longer side. */
export function boxAround(ring: Ring): { centre: Point; along: Point; length: number; width: number } {
  const edges = ring.map(([ax, az], index) => {
    const [bx, bz] = ring[(index + 1) % ring.length]!;
    return [bx - ax, bz - az, Math.hypot(bx - ax, bz - az)] as const;
  });
  let [ux, uz, most] = [1, 0, 0];
  for (const [dx, dz, own] of edges) {
    if (own < 0.5) continue;
    const [x, z] = [dx / own, dz / own];
    const agreeing = edges.reduce((sum, [ex, ez, length]) => {
      const isLined = Math.min(Math.abs(ex * z - ez * x), Math.abs(ex * x + ez * z)) < PARALLEL * length;
      return isLined ? sum + length : sum;
    }, 0);
    if (agreeing > most) [ux, uz, most] = [x, z, agreeing];
  }
  const us = ring.map(([x, z]) => x * ux + z * uz);
  const vs = ring.map(([x, z]) => -x * uz + z * ux);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
  const centre: Point = [u * ux - v * uz, u * uz + v * ux];
  const [length, width] = [u1 - u0, v1 - v0];
  return length >= width
    ? { centre, along: [ux, uz], length, width }
    : { centre, along: [-uz, ux], length: width, width: length };
}
