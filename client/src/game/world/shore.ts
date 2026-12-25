import type { Point, Rect, WorldData } from '@deliveras/shared';
import { Matrix4, type BufferGeometry } from 'three';
import { QuadMesh, toColor } from './quad-mesh.ts';

export interface ShoreEdge {
  from: Point;
  to: Point;
  length: number;
  /** Unit vector out to sea. */
  seaward: Point;
}

/** The edges between land and sea with an end inside `area`. Outlines run clockwise on the map. */
export function shoreEdges(land: WorldData['land'], { minX, maxX, minZ, maxZ }: Rect): ShoreEdge[] {
  const isNear = ([x, z]: Point): boolean => x > minX && x < maxX && z > minZ && z < maxZ;
  return land.flatMap((ring) =>
    ring.flatMap((from, index) => {
      const to = ring[(index + 1) % ring.length]!;
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (length < 0.05 || (!isNear(from) && !isNear(to))) return [];
      return [{ from, to, length, seaward: [(to[1] - from[1]) / length, -(to[0] - from[0]) / length] as const }];
    }),
  );
}

const COPING = { width: 0.75, height: 0.14 } as const;
const WALL_FOOT = -2;
const TIDE_MARK = -1.05;
const [STONE, WALL, ALGAE] = [toColor('#cbc5b8'), toColor('#9d978a'), toColor('#3a4034')];

/** Quay walls with a stone edge along the top, down to below the water. */
export function buildQuayWalls(edges: readonly ShoreEdge[]): BufferGeometry {
  const mesh = new QuadMesh();
  for (const { from, to, length, seaward } of edges) {
    const [nx, nz] = seaward;
    const [dx, dz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
    /** Seen from the sea the edge runs from right to left; neighbours overlap to close the corners. */
    const at = (isLeft: boolean, inland: number): Point => {
      const [x, z] = isLeft ? to : from;
      const extra = isLeft ? 0.2 : -0.2;
      return [x + dx * extra - nx * inland, z + dz * extra - nz * inland];
    };
    const face = (low: number, high: number, inland: number, sign: 1 | -1, color: typeof STONE): void => {
      const [a, b] = [at(sign > 0, inland), at(sign < 0, inland)];
      mesh.quad(
        [
          [a[0], low, a[1]],
          [b[0], low, b[1]],
          [b[0], high, b[1]],
          [a[0], high, a[1]],
        ],
        [nx * sign, 0, nz * sign],
        [0, low, length, high],
        color,
      );
    };
    face(WALL_FOOT, TIDE_MARK, 0, 1, ALGAE);
    face(TIDE_MARK, 0, 0, 1, WALL);
    face(0, COPING.height, 0, 1, STONE);
    face(-0.4, COPING.height, COPING.width, -1, STONE);
    mesh.ground(at(false, 0), at(false, COPING.width), at(true, COPING.width), at(true, 0), COPING.height, STONE);
  }
  return mesh.build();
}

const BOLLARD = { step: 17, inland: 1.5 } as const;

/** Mooring bollards along the edges inside the area. */
export function placeBollards(edges: readonly ShoreEdge[]): Matrix4[] {
  return edges.flatMap(({ from, to, length, seaward }) =>
    Array.from({ length: Math.floor(length / BOLLARD.step) }, (_, index) => {
      const share = ((index + 0.5) * BOLLARD.step) / length;
      return new Matrix4().makeTranslation(
        from[0] + (to[0] - from[0]) * share - seaward[0] * BOLLARD.inland,
        0,
        from[1] + (to[1] - from[1]) * share - seaward[1] * BOLLARD.inland,
      );
    }),
  );
}
