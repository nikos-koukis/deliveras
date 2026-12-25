import { describe, expect, it } from 'vitest';
import { crossingBetween, locate, middleOf, pullTo, stanceAt, toTrack } from './car-path.ts';
import { CAR_AXLE } from './constants.ts';

const east = toTrack([
  [0, 0],
  [20, 0],
]);
const south = toTrack([
  [28, 8],
  [28, 40],
]);

describe('locate', () => {
  it('finds a spot and its direction, also past both ends', () => {
    const track = toTrack([
      [0, 0],
      [10, 0],
      [10, 10],
    ]);
    expect(track.length).toBe(20);
    expect(locate(track, 4)).toEqual({ at: [4, 0], dir: [1, 0] });
    expect(locate(track, 14)).toEqual({ at: [10, 4], dir: [0, 1] });
    expect(locate(track, -2).at).toEqual([-2, 0]);
    expect(locate(track, 23).at).toEqual([10, 13]);
  });
});

describe('crossingBetween', () => {
  it('leaves one lane and enters the next in their own directions', () => {
    const curve = crossingBetween(east, south);
    expect(curve.points[0]).toEqual([20, 0]);
    expect(curve.points.at(-1)).toEqual([28, 8]);
    expect(locate(curve, 0).dir[0]).toBeCloseTo(1, 2);
    expect(locate(curve, curve.length).dir[1]).toBeCloseTo(1, 2);
  });

  it('keeps further from the inner corner with more swing', () => {
    // The curve bends round the point (20, 8); both of its ends stay where they are.
    const fromCorner = (swing?: number): number => {
      const curve = crossingBetween(east, south, swing);
      const [x, z] = locate(curve, curve.length / 2).at;
      return Math.hypot(x - 20, z - 8);
    };
    expect(fromCorner(0.8)).toBeGreaterThan(fromCorner() + 0.5);
  });
});

describe('pullTo', () => {
  it('drags the rear wheels along without sliding them sideways', () => {
    const curve = crossingBetween(east, south);
    let stance = stanceAt(locate(east, 20 - CAR_AXLE));
    for (let along = 0.1; along < curve.length; along += 0.1) {
      const next = pullTo(stance, locate(curve, along).at);
      const [dx, dz] = [next.rear[0] - stance.rear[0], next.rear[1] - stance.rear[1]];
      expect(Math.abs(dx * -next.dir[1] + dz * next.dir[0])).toBeLessThan(0.005);
      stance = next;
    }
    // The rear took the shorter way: the car is not quite straight yet.
    expect(stance.dir[1]).toBeGreaterThan(0.8);
    expect(stance.dir[1]).toBeLessThan(0.99);
    expect(Math.hypot(...stance.dir)).toBeCloseTo(1);
  });

  it('leaves a car on a straight road where the road says', () => {
    const stance = pullTo(stanceAt(locate(east, 5)), locate(east, 5.5 + CAR_AXLE).at);
    expect(middleOf(stance)[0]).toBeCloseTo(5.5);
    expect(stance.dir).toEqual([1, 0]);
  });
});
