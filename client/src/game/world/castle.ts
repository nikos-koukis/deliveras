import type { Point } from '@deliveras/shared';
import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2 } from 'three';
import { buildFlat } from './flat-mesh.ts';
import { ModelBuilder } from './model-builder.ts';

const STONE = '#c4b08a';
const STONE_LIGHT = '#d2c09b';
const ROOF = '#8a4a34';
/** The top of the hill, and the height of the walls on it. */
const HILL = 11;
const WALL = { height: 10, thickness: 2.4, foot: 6 } as const;
const MERLON = { width: 1.3, height: 1.4, step: 2.6 } as const;
const TOWER = { radius: 4.6, height: 14.5, turn: 0.75 } as const;
const COURT = 5;

export interface CastleModel {
  walls: BufferGeometry;
  /** Slope and courtyard: earth and dry grass. */
  hill: BufferGeometry;
}

/** The ground between the foot of the hill and the walls, rising from one to the other. */
function buildSlope(foot: readonly Point[], top: readonly Point[]): BufferGeometry {
  const toVectors = (ring: readonly Point[]): Vector2[] => ring.map(([x, z]) => new Vector2(x, z));
  const [outer, hole] = [toVectors(foot), toVectors(top.toReversed())];
  const corners = [...outer, ...hole];
  const heightOf = (index: number): number => (index < outer.length ? -0.1 : HILL);
  const positions: number[] = [];
  for (const [i, j, k] of ShapeUtils.triangulateShape(outer, [hole]) as Array<[number, number, number]>) {
    const [a, b, c] = [corners[i]!, corners[j]!, corners[k]!];
    const isUp = (b.y - a.y) * (c.x - a.x) - (b.x - a.x) * (c.y - a.y) > 0;
    for (const index of isUp ? [i, j, k] : [i, k, j]) {
      positions.push(corners[index]!.x, heightOf(index), corners[index]!.y);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** The castle of Patras on its real outline: walls with battlements, towers at the corners and the keep. */
export function createCastleOnHill(outline: readonly Point[], foot: readonly Point[]): CastleModel {
  const model = new ModelBuilder({ smooth: true });
  const base = HILL - WALL.foot;
  const top = HILL + WALL.height;
  let lastTower: Point | undefined;
  for (const [index, [ax, az]] of outline.entries()) {
    const [bx, bz] = outline[(index + 1) % outline.length]!;
    const [px, pz] = outline[(index + outline.length - 1) % outline.length]!;
    const length = Math.hypot(bx - ax, bz - az);
    if (length < 0.2) continue;
    const [dx, dz] = [(bx - ax) / length, (bz - az) / length];
    const rotation = [0, -Math.atan2(dz, dx), 0] as const;
    // Outlines run clockwise on the map, so inwards is to the right.
    const at = (along: number, y: number, inwards: number): [number, number, number] => [
      ax + dx * along - dz * inwards,
      y,
      az + dz * along + dx * inwards,
    ];
    model.box([length + 1.2, top - base, WALL.thickness], {
      at: at(length / 2, (base + top) / 2, WALL.thickness / 2),
      color: index % 3 === 0 ? STONE_LIGHT : STONE,
      rotation,
    });
    const merlons = Math.floor(length / MERLON.step);
    for (let merlon = 0; merlon < merlons; merlon += 1) {
      model.box([MERLON.width, MERLON.height, 0.6], {
        at: at(((merlon + 0.5) * length) / merlons, top + MERLON.height / 2, 0.3),
        color: STONE_LIGHT,
        rotation,
      });
    }
    // A tower wherever the wall turns sharply outwards, but never two side by side.
    const before = Math.hypot(ax - px, az - pz) || 1;
    const turn = ((ax - px) / before) * dz - ((az - pz) / before) * dx;
    const isClear = !lastTower || Math.hypot(lastTower[0] - ax, lastTower[1] - az) > 26;
    if (turn < Math.sin(TOWER.turn) || !isClear) continue;
    lastTower = [ax, az];
    const height = HILL + TOWER.height;
    model
      .cylinder(TOWER.radius, TOWER.radius + 1.1, height - base, 20, {
        at: [ax, (height + base) / 2, az],
        color: STONE,
      })
      .cylinder(TOWER.radius + 0.5, TOWER.radius + 0.2, 1, 20, { at: [ax, height - 0.4, az], color: STONE_LIGHT });
    for (let merlon = 0; merlon < 10; merlon += 1) {
      const angle = (merlon / 10) * Math.PI * 2;
      const out = TOWER.radius + 0.1;
      model.box([1.5, 1.4, 0.6], {
        at: [ax + Math.sin(angle) * out, height + 0.7, az + Math.cos(angle) * out],
        color: STONE_LIGHT,
        rotation: [0, angle, 0],
      });
    }
  }

  // The inner keep stands in the corner farthest from the sea side gate, with the flag on top.
  const [cx, cz] = foot.reduce<[number, number]>(
    ([sx, sz], [x, z]) => [sx + x / foot.length, sz + z / foot.length],
    [0, 0],
  );
  const keep = HILL + COURT;
  model
    .box([22, 17, 18], { at: [cx, keep + 5, cz], color: STONE })
    .box([23.4, 1.3, 19.4], { at: [cx, keep + 13.7, cz], color: STONE_LIGHT })
    .box([9, 27, 9], { at: [cx + 8, keep + 9, cz - 6], color: STONE_LIGHT })
    .box([10.2, 1.2, 10.2], { at: [cx + 8, keep + 22.6, cz - 6], color: STONE })
    .gable(12, 3.4, 9, { at: [cx - 20, keep + 5.4, cz + 14], color: ROOF })
    .box([11, 7, 8], { at: [cx - 20, keep + 2, cz + 14], color: STONE })
    .cylinder(0.12, 0.16, 11, 8, { at: [cx + 8, keep + 28.5, cz - 6], color: '#c8c8c8' })
    .box([5.4, 3.4, 0.08], { at: [cx + 10.8, keep + 32, cz - 6], color: '#2358a6' })
    .box([5.4, 0.5, 0.12], { at: [cx + 10.8, keep + 32, cz - 6], color: '#e8e8e8' })
    .box([0.6, 3.4, 0.12], { at: [cx + 9.6, keep + 32, cz - 6], color: '#e8e8e8' });
  for (let merlon = 0; merlon < 28; merlon += 1) {
    const isAcross = merlon < 14;
    const step = (merlon % 14) - 6.5;
    const side = step < 0 ? -1 : 1;
    const place = Math.abs(step) - 3.5;
    model.box(isAcross ? [1.5, 1.4, 0.7] : [0.7, 1.4, 1.5], {
      at: isAcross ? [cx + place * 3, keep + 15, cz + side * 9.2] : [cx + side * 11.2, keep + 15, cz + place * 2.6],
      color: STONE_LIGHT,
    });
  }

  const court = buildFlat([outline], HILL + COURT);
  const slope = buildSlope(foot, outline);
  court.deleteAttribute('uv');
  return { walls: model.build(), hill: mergeFlat(slope, court) };
}

/** Joins the slope and the indexed courtyard into one geometry. */
function mergeFlat(slope: BufferGeometry, court: BufferGeometry): BufferGeometry {
  const loose = court.toNonIndexed();
  const merged = new BufferGeometry();
  for (const name of ['position', 'normal'] as const) {
    const [a, b] = [slope.getAttribute(name).array, loose.getAttribute(name).array];
    const joined = new Float32Array(a.length + b.length);
    joined.set(a, 0);
    joined.set(b, a.length);
    merged.setAttribute(name, new Float32BufferAttribute(joined, 3));
  }
  for (const part of [slope, court, loose]) part.dispose();
  return merged;
}
