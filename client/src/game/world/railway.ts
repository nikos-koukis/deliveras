import type { Point, WorldData } from '@deliveras/shared';
import type { BufferGeometry } from 'three';
import { QuadMesh, toColor } from './quad-mesh.ts';
import { distanceToRoad, groundHeight, type RoadField } from './road-field.ts';

/** The narrow-gauge line along the seafront. Metres. */
const GAUGE = 1;
const RAIL_WIDTH = 0.08;
const SLEEPER = { step: 0.65, length: 1.7, width: 0.22 } as const;
const PIECE = 3;
const [STEEL, TIMBER] = [toColor('#8a8378'), toColor('#4a4038')];

/** Rails and sleepers. Where a road crosses only the rails show, set into the asphalt. */
export function buildRailway(rails: WorldData['rails'], field: RoadField): BufferGeometry {
  const mesh = new QuadMesh();
  for (const path of rails) {
    let carry = 0;
    for (let index = 1; index < path.length; index += 1) {
      const [from, to] = [path[index - 1]!, path[index]!];
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
      if (length < 0.01) continue;
      const [dx, dz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
      const at = (along: number, across: number): Point => [
        from[0] + dx * along - dz * across,
        from[1] + dz * along + dx * across,
      ];
      const heightAt = (along: number, across: number): number => groundHeight(field, ...at(along, across)) + 0.035;
      const strip = (start: number, end: number, across: number, width: number, color: typeof STEEL): void => {
        const [low, high] = [across - width / 2, across + width / 2];
        const [y0, y1] = [heightAt(start, across), heightAt(end, across)];
        const [a, b, c, d] = [at(start, low), at(start, high), at(end, high), at(end, low)];
        mesh.quad(
          [
            [a[0], y0, a[1]],
            [b[0], y0, b[1]],
            [c[0], y1, c[1]],
            [d[0], y1, d[1]],
          ],
          [0, 1, 0],
          undefined,
          color,
        );
      };
      const pieces = Math.max(1, Math.round(length / PIECE));
      for (let piece = 0; piece < pieces; piece += 1) {
        for (const side of [-1, 1]) {
          const [start, end] = [(piece * length) / pieces, ((piece + 1) * length) / pieces];
          strip(start, end, (side * GAUGE) / 2, RAIL_WIDTH, STEEL);
        }
      }
      for (; carry < length; carry += SLEEPER.step) {
        const [x, z] = at(carry, 0);
        if (distanceToRoad(field, x, z) < 1) continue;
        const y = 0.015;
        const [half, reach] = [SLEEPER.width / 2, SLEEPER.length / 2];
        mesh.ground(
          at(carry - half, -reach),
          at(carry - half, reach),
          at(carry + half, reach),
          at(carry + half, -reach),
          y,
          TIMBER,
        );
      }
      carry -= length;
    }
  }
  return mesh.build();
}
