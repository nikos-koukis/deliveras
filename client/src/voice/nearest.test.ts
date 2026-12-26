import { MAX_VOICES } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { nearestRiders } from './nearest.ts';

const HERE = { x: 0, z: 0 };
/** Riders `r1`, `r2`, … at 100 m, 200 m, … */
const crowd = (count: number): Map<string, { x: number; z: number }> =>
  new Map(Array.from({ length: count }, (_, index) => [`r${index + 1}`, { x: 0, z: (index + 1) * 100 }]));

describe('choosing who to talk to', () => {
  it('takes everyone while there is room, no matter how far', () => {
    expect(nearestRiders(crowd(3), HERE, new Set())).toEqual(new Set(['r1', 'r2', 'r3']));
    expect(nearestRiders(new Map(), HERE, new Set())).toEqual(new Set());
  });

  it('takes the nearest ones of a crowd', () => {
    const chosen = nearestRiders(crowd(20), { x: 0, z: 2_000 }, new Set());
    expect(chosen.size).toBe(MAX_VOICES);
    expect(chosen.has('r20')).toBe(true);
    expect(chosen.has('r1')).toBe(false);
  });

  it('stays with a rider until someone else is clearly closer', () => {
    const riders = crowd(MAX_VOICES + 1);
    const last = `r${MAX_VOICES + 1}`;
    expect(nearestRiders(riders, HERE, new Set([last])).has(last)).toBe(true);
    riders.set(last, { x: 0, z: 2_000 });
    expect(nearestRiders(riders, HERE, new Set([last])).has(last)).toBe(false);
  });
});
