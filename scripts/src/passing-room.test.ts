import { TreeKind, type ParkedCar, type Point } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { fitLane, keepPassable, type Roadside } from './passing-room.ts';
import { RingIndex } from './planar.ts';

const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
/** A lane along x between two rows of houses, `left` and `right` metres from it. */
const lane: Point[] = [
  [0, 0],
  [60, 0],
];
const between = (left: number, right: number): RingIndex =>
  new RingIndex([box(-10, -left - 20, 70, -left), box(-10, right, 70, right + 20)]);

describe('fitLane', () => {
  it('leaves a lane alone that has room on one side', () => {
    expect(fitLane(lane, between(1.5, 4))).toEqual(lane);
  });

  it('moves a lane out of a wall and leaves room for a scooter', () => {
    const fitted = fitLane(lane, between(0.5, 5))!;
    for (const [, z] of fitted) {
      // Half a car and some space to the near wall; a car and a scooter to the other.
      expect(z + 0.5).toBeGreaterThan(1);
      expect(5 - z).toBeGreaterThan(0.86 + 1.4);
    }
  });

  it('moves over bit by bit before a house that sticks out', () => {
    const fitted = fitLane(lane, new RingIndex([box(-10, -30, 70, -6), box(-10, 6, 70, 30), box(30, -6, 40, 0)]))!;
    const steepest = fitted
      .slice(1)
      .map(([x, z], index) => Math.abs(z - fitted[index]![1]) / Math.abs(x - fitted[index]![0]));
    expect(Math.max(...steepest)).toBeLessThan(0.16);
    expect(Math.max(...fitted.map(([, z]) => z))).toBeGreaterThan(1);
    expect(fitted[0]).toEqual([0, 0]);
  });

  it('keeps cars out of streets where a scooter does not fit beside them', () => {
    expect(fitLane(lane, between(1.5, 1.5))).toBeUndefined();
  });
});

describe('keepPassable', () => {
  const car = (x: number, z: number): ParkedCar => ({ at: [x, z], rotY: Math.PI / 2, tint: 0 });
  const nothing: Roadside = { cars: [], trees: [], lamps: [] };

  it('leaves everything in a wide street', () => {
    const roadside = { ...nothing, cars: [car(20, 3), car(30, 3)] };
    expect(keepPassable([{ points: lane }], between(5, 5), roadside, [])).toEqual(roadside);
  });

  it('takes away the parked cars that close a narrow street, and only those', () => {
    const roadside = { ...nothing, cars: [car(20, 2.2), car(30, 2.2), car(200, 2.2)] };
    expect(keepPassable([{ points: lane }], between(1.5, 3.2), roadside, []).cars).toEqual([car(200, 2.2)]);
  });

  it('rather takes a parked car than a tree or a lamp', () => {
    const roadside: Roadside = {
      cars: [car(30, 2)],
      trees: [{ at: [30, -2], kind: TreeKind.Orange, scale: 1 }],
      lamps: [{ at: [30, -2.4], rotY: 0 }],
    };
    const left = keepPassable([{ points: lane }], between(3, 3), roadside, []);
    expect(left).toEqual({ ...roadside, cars: [] });
  });

  it('never counts on a pole that has to stay', () => {
    const roadside = { ...nothing, cars: [car(30, 2)] };
    expect(keepPassable([{ points: lane }], between(3, 3), roadside, [[30, -2]]).cars).toEqual([]);
  });
});
