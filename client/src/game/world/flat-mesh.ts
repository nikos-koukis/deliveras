import type { Point } from '@deliveras/shared';
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';

/** Level polygons that face up, in one geometry. UVs are world metres, so neighbours tile seamlessly. */
export function buildFlat(rings: ReadonlyArray<readonly Point[]>, y: number): BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (const ring of rings) {
    const base = positions.length / 3;
    for (const [x, z] of ring) {
      positions.push(x, y, z);
      uvs.push(x, -z);
    }
    const corners = ring.map(([x, z]) => new Vector2(x, z));
    for (const [i, j, k] of ShapeUtils.triangulateShape(corners, []) as Array<[number, number, number]>) {
      const [a, b, c] = [corners[i]!, corners[j]!, corners[k]!];
      const isUp = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0;
      indices.push(base + i, base + (isUp ? j : k), base + (isUp ? k : j));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  const normals = positions.map((_, index) => Number(index % 3 === 1));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}
