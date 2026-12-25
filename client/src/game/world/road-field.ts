import { StreetSurface, type Point, type WorldData } from '@deliveras/shared';
import { MathUtils } from 'three';

/** Distances beyond this many metres from an edge are all the same to the shaders. */
export const FIELD_RANGE = 3.2;
/** The road lies this far below the pavement. */
export const ROAD_DEPTH = 0.14;
const STEP = 0.5;
/** The ground is drawn in full this far past the bounds. Streets stop just before it. */
export const FIELD_MARGIN = 90;

/**
 * Signed distance to the nearest road edge and to the nearest edge of a pedestrian street,
 * on a half-metre grid: negative inside. One lookup answers "is this road, kerb or
 * pavement?" for the ground shader, the kerb mesh and the bump under the wheels.
 */
export interface RoadField {
  minX: number;
  minZ: number;
  step: number;
  columns: number;
  rows: number;
  /** Two bytes per cell: road, pedestrian. */
  data: Uint8Array;
}

const encode = (metres: number): number =>
  Math.round(((Math.max(-FIELD_RANGE, Math.min(FIELD_RANGE, metres)) + FIELD_RANGE) / (2 * FIELD_RANGE)) * 255);
const decode = (byte: number): number => (byte / 255) * 2 * FIELD_RANGE - FIELD_RANGE;

export function buildRoadField({
  streets,
  byways,
  yards,
  bounds,
}: Pick<WorldData, 'streets' | 'byways' | 'yards' | 'bounds'>): RoadField {
  const [minX, minZ] = [bounds.minX - FIELD_MARGIN, bounds.minZ - FIELD_MARGIN];
  const columns = Math.ceil((bounds.maxX + FIELD_MARGIN - minX) / STEP);
  const rows = Math.ceil((bounds.maxZ + FIELD_MARGIN - minZ) / STEP);
  const data = new Uint8Array(columns * rows * 2).fill(255);

  const stamp = ([ax, az]: Point, [bx, bz]: Point, half: number, channel: 0 | 1): void => {
    const reach = half + FIELD_RANGE;
    const [dx, dz] = [bx - ax, bz - az];
    const lengthSquared = dx * dx + dz * dz || 1;
    const fromColumn = Math.max(0, Math.floor((Math.min(ax, bx) - reach - minX) / STEP));
    const toColumn = Math.min(columns - 1, Math.ceil((Math.max(ax, bx) + reach - minX) / STEP));
    const fromRow = Math.max(0, Math.floor((Math.min(az, bz) - reach - minZ) / STEP));
    const toRow = Math.min(rows - 1, Math.ceil((Math.max(az, bz) + reach - minZ) / STEP));
    for (let row = fromRow; row <= toRow; row += 1) {
      const z = minZ + (row + 0.5) * STEP;
      for (let column = fromColumn; column <= toColumn; column += 1) {
        const x = minX + (column + 0.5) * STEP;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / lengthSquared));
        const value = encode(Math.hypot(x - ax - t * dx, z - az - t * dz) - half);
        const at = (row * columns + column) * 2 + channel;
        if (value < data[at]!) data[at] = value;
      }
    }
  };
  /** Asphalt from edge to edge: the outline gives the distances, a scan of each row what is inside. */
  const fill = (ring: readonly Point[]): void => {
    for (const [index, from] of ring.entries()) stamp(from, ring[(index + 1) % ring.length]!, 0, 0);
    const zs = ring.map(([, z]) => z);
    const fromRow = Math.max(0, Math.floor((Math.min(...zs) - minZ) / STEP));
    const toRow = Math.min(rows - 1, Math.ceil((Math.max(...zs) - minZ) / STEP));
    for (let row = fromRow; row <= toRow; row += 1) {
      const z = minZ + (row + 0.5) * STEP;
      const crossings = ring
        .flatMap(([ax, az], index) => {
          const [bx, bz] = ring[(index + 1) % ring.length]!;
          return az > z !== bz > z ? [ax + ((z - az) / (bz - az)) * (bx - ax)] : [];
        })
        .sort((a, b) => a - b);
      for (let pair = 0; pair + 1 < crossings.length; pair += 2) {
        const first = Math.max(0, Math.ceil((crossings[pair]! - minX) / STEP - 0.5));
        const last = Math.min(columns - 1, Math.floor((crossings[pair + 1]! - minX) / STEP - 0.5));
        for (let column = first; column <= last; column += 1) {
          const at = (row * columns + column) * 2;
          // Outside distances are positive, so mirrored they are the depth inside.
          data[at] = Math.min(data[at]!, 255 - data[at]!);
        }
      }
    }
  };
  // Before the streets: their distances must not be mirrored.
  for (const yard of yards) fill(yard);
  for (const { surface, width, paths } of [...streets, ...byways]) {
    const channel = surface === StreetSurface.Pedestrian ? 1 : 0;
    for (const path of paths) {
      for (let index = 1; index < path.length; index += 1) stamp(path[index - 1]!, path[index]!, width / 2, channel);
    }
  }
  return { minX, minZ, step: STEP, columns, rows, data };
}

/** Metres to the nearest road edge: negative on the road. Smooth between grid points. */
export function distanceToRoad(field: RoadField, x: number, z: number): number {
  const { minX, minZ, step, columns, rows, data } = field;
  const column = Math.max(0, Math.min(columns - 1.001, (x - minX) / step - 0.5));
  const row = Math.max(0, Math.min(rows - 1.001, (z - minZ) / step - 0.5));
  const [c, r] = [Math.floor(column), Math.floor(row)];
  const [u, v] = [column - c, row - r];
  const at = (dc: number, dr: number): number =>
    decode(data[(Math.min(rows - 1, r + dr) * columns + Math.min(columns - 1, c + dc)) * 2]!);
  return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
}

/** Height of the ground under a wheel. The step at the kerb is spread a little, so riders roll over it. */
export function groundHeight(field: RoadField, x: number, z: number): number {
  return ROAD_DEPTH * (MathUtils.smoothstep(distanceToRoad(field, x, z), -0.3, 0.05) - 1);
}

/**
 * Traces the road edges (marching squares) as short segments with the road on their left.
 * They follow every bend and junction, however the streets overlap.
 */
export function traceKerbs(field: RoadField, every = 2): Array<readonly [Point, Point]> {
  const { minX, minZ, step, columns, rows, data } = field;
  const segments: Array<readonly [Point, Point]> = [];
  const size = step * every;
  const valueAt = (column: number, row: number): number => decode(data[(row * columns + column) * 2]!);
  for (let row = 0; row + every < rows; row += every) {
    for (let column = 0; column + every < columns; column += every) {
      const [a, b, c, d] = [
        valueAt(column, row),
        valueAt(column + every, row),
        valueAt(column + every, row + every),
        valueAt(column, row + every),
      ];
      const inside = Number(a < 0) + Number(b < 0) + Number(c < 0) + Number(d < 0);
      if (inside === 0 || inside === 4) continue;
      const [x, z] = [minX + (column + 0.5) * step, minZ + (row + 0.5) * step];
      const corners: ReadonlyArray<readonly [number, Point]> = [
        [a, [x, z]],
        [b, [x + size, z]],
        [c, [x + size, z + size]],
        [d, [x, z + size]],
      ];
      // Walk round the cell; the road is entered once and left once (or twice in the saddle case).
      const enters: Point[] = [];
      const leaves: Point[] = [];
      for (const [index, [value, at]] of corners.entries()) {
        const [nextValue, next] = corners[(index + 1) % 4]!;
        if (value < 0 === nextValue < 0) continue;
        const share = value / (value - nextValue);
        const crossing: Point = [at[0] + (next[0] - at[0]) * share, at[1] + (next[1] - at[1]) * share];
        if (value < 0) leaves.push(crossing);
        else enters.push(crossing);
      }
      for (const [index, enter] of enters.entries()) segments.push([enter, leaves[index]!]);
    }
  }
  return segments;
}
