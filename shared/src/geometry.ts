/** A point on the ground plane: `[x, z]` in metres. North (the sea) is -z, east is +x. */
export type Point = readonly [x: number, z: number];

export function distance(ax: number, az: number, bx: number, bz: number): number {
  return Math.hypot(ax - bx, az - bz);
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** City-block distance: closer to what a rider really drives on a street grid. */
export function manhattanDistance(a: Point, b: Point): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
}

export interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

/** The same rectangle with `margin` metres added on every side. */
export const grow = ({ minX, maxX, minZ, maxZ }: Rect, margin: number): Rect => ({
  minX: minX - margin,
  maxX: maxX + margin,
  minZ: minZ - margin,
  maxZ: maxZ + margin,
});

/**
 * The part of a ring inside a rectangle, or an empty ring (Sutherland–Hodgman). When that is
 * several parts, they stay connected by edges of no width along the border.
 */
export function clipRing(ring: readonly Point[], { minX, maxX, minZ, maxZ }: Rect): Point[] {
  const borders = [
    { axis: 0, limit: minX, sign: 1 },
    { axis: 0, limit: maxX, sign: -1 },
    { axis: 1, limit: minZ, sign: 1 },
    { axis: 1, limit: maxZ, sign: -1 },
  ] as const;
  let kept = [...ring];
  for (const { axis, limit, sign } of borders) {
    const depth = (point: Point): number => (point[axis] - limit) * sign;
    kept = kept.flatMap((point, index) => {
      const next = kept[(index + 1) % kept.length]!;
      const [here, there] = [depth(point), depth(next)];
      const inside = here >= 0 ? [point] : [];
      if (here >= 0 === there >= 0) return inside;
      const share = here / (here - there);
      return [...inside, [point[0] + (next[0] - point[0]) * share, point[1] + (next[1] - point[1]) * share] as const];
    });
  }
  return kept.length >= 3 ? kept : [];
}
