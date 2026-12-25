import { describe, expect, it } from 'vitest';
import { clipRing, grow, type Point } from './geometry.ts';

const RECT = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };
const areaOf = (ring: readonly Point[]): number =>
  Math.abs(
    ring.reduce((sum, [ax, az], index) => {
      const [bx, bz] = ring[(index + 1) % ring.length]!;
      return sum + ax * bz - bx * az;
    }, 0),
  ) / 2;

describe('clipRing', () => {
  it('leaves a ring inside the rectangle as it is', () => {
    const ring: Point[] = [
      [2, 2],
      [8, 2],
      [8, 8],
    ];
    expect(clipRing(ring, RECT)).toEqual(ring);
  });

  it('keeps only the part inside', () => {
    const ring: Point[] = [
      [5, -5],
      [15, -5],
      [15, 5],
      [5, 5],
    ];
    const kept = clipRing(ring, RECT);
    expect(areaOf(kept)).toBeCloseTo(25);
    for (const [x, z] of kept) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(10);
      expect(z).toBeGreaterThanOrEqual(0);
      expect(z).toBeLessThanOrEqual(10);
    }
  });

  it('becomes the rectangle when the ring surrounds it, and nothing when it is elsewhere', () => {
    const around: Point[] = [
      [-50, -50],
      [50, -50],
      [50, 50],
      [-50, 50],
    ];
    expect(areaOf(clipRing(around, RECT))).toBeCloseTo(100);
    expect(
      clipRing(
        around.map(([x, z]): Point => [x + 200, z]),
        RECT,
      ),
    ).toEqual([]);
  });
});

describe('grow', () => {
  it('adds the margin on every side', () => {
    expect(grow(RECT, 5)).toEqual({ minX: -5, maxX: 15, minZ: -5, maxZ: 15 });
  });
});
