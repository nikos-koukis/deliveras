import type { Point, Street } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { buildRoadField, distanceToRoad, groundHeight, ROAD_DEPTH, traceKerbs } from './road-field.ts';

const street = (surface: Street['surface'], ...paths: Street['paths']): Street => ({
  key: 'a',
  sign: 'Α',
  latin: 'A',
  label: 'Α',
  surface,
  width: 8,
  paths,
  oneWay: true,
});
const bounds = { minX: -40, maxX: 40, minZ: -40, maxZ: 40 };

describe('road field', () => {
  const streets = [
    street('asphalt', [
      [-40, 0],
      [40, 0],
    ]),
    street('pedestrian', [
      [0, -40],
      [0, 40],
    ]),
  ];
  const field = buildRoadField({ streets, byways: [], yards: [], bounds });

  it('knows the distance to the kerb on both sides, and ignores pedestrian streets', () => {
    expect(distanceToRoad(field, 10, 0)).toBeCloseTo(-3.2, 1);
    expect(distanceToRoad(field, 10, 3)).toBeCloseTo(-1, 1);
    expect(distanceToRoad(field, 10, -5)).toBeCloseTo(1, 1);
    expect(distanceToRoad(field, 0, 30)).toBeCloseTo(3.2, 1);
    expect(distanceToRoad(field, 9_999, 9_999)).toBeCloseTo(3.2, 1);
  });

  it('lays car parks at road level, whatever their shape', () => {
    const yards: Point[][] = [
      [
        [10, 12],
        [34, 12],
        [34, 30],
        [22, 20],
        [10, 30],
      ],
      [
        [12, 12],
        [30, 12],
        [30, 16],
        [12, 16],
      ],
    ];
    const withYards = buildRoadField({ streets, byways: [], yards, bounds });
    expect(distanceToRoad(withYards, 20, 14)).toBeLessThan(-1.5);
    expect(distanceToRoad(withYards, 11, 27)).toBeCloseTo(-1, 0);
    // The notch between the two arms stays pavement.
    expect(distanceToRoad(withYards, 22, 26)).toBeGreaterThan(2);
    expect(distanceToRoad(withYards, 10, 0)).toBeCloseTo(-3.2, 1);
  });

  it('drops from the pavement to the road at the kerb', () => {
    expect(groundHeight(field, 10, 0)).toBeCloseTo(-ROAD_DEPTH);
    expect(groundHeight(field, 10, 6)).toBeCloseTo(0);
    const onKerb = groundHeight(field, 10, 3.9);
    expect(onKerb).toBeGreaterThan(-ROAD_DEPTH);
    expect(onKerb).toBeLessThan(0);
  });

  it('traces a kerb on each side with the road always on the same hand', () => {
    const segments = traceKerbs(field);
    const straight = segments.filter(([[x]]) => Math.abs(x) < 35);
    expect(straight.length).toBeGreaterThan(130);
    for (const [[ax, az], [bx, bz]] of straight) {
      expect(Math.abs(az)).toBeCloseTo(4, 1);
      // Seen from above with -z up, left of the segment is the road.
      const [leftX, leftZ] = [bz - az, -(bx - ax)];
      const length = Math.hypot(leftX, leftZ);
      expect(distanceToRoad(field, (ax + bx) / 2 + leftX / length, (az + bz) / 2 + leftZ / length)).toBeLessThan(0);
    }
  });
});
