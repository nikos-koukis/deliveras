import type { Point } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { shoreEdges } from './shore.ts';

describe('shore', () => {
  // A quay along z = 0 with the land behind it, clockwise on the map.
  const land: Point[][] = [
    [
      [-900, 0],
      [0, 0],
      [900, 0],
      [900, 900],
      [-900, 900],
    ],
  ];
  const area = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };

  it('keeps the edges near the city and knows which side is the sea', () => {
    const edges = shoreEdges(land, area);
    expect(edges).toHaveLength(2);
    for (const { seaward } of edges) {
      expect(seaward[0]).toBeCloseTo(0);
      expect(seaward[1]).toBeCloseTo(-1);
    }
  });
});
