import { describe, expect, it } from 'vitest';
import { FULL_RESOLUTION, lowerResolution, raiseResolution, type Resolution } from './resolution.ts';

const lowered = (times: number, room: number): Resolution =>
  Array.from({ length: times }).reduce<Resolution>((now) => lowerResolution(now, room), FULL_RESOLUTION);

describe('resolution', () => {
  it('goes down in steps and never below what the level allows', () => {
    expect(lowered(1, 1).reduction).toBe(0.25);
    expect(lowered(3, 1).reduction).toBe(0.75);
    expect(lowered(20, 1).reduction).toBe(1);
    expect(lowered(20, 0.6).reduction).toBe(0.6);
  });

  it('stays as it is on a screen that has nothing to give', () => {
    expect(lowerResolution(FULL_RESOLUTION, 0)).toBe(FULL_RESOLUTION);
  });

  it('comes back when frames are on time, but not past full', () => {
    expect(raiseResolution(lowered(2, 1)).reduction).toBe(0.25);
    expect(raiseResolution(FULL_RESOLUTION)).toBe(FULL_RESOLUTION);
  });

  it('stops swinging after three reductions', () => {
    const settled = lowered(3, 1);
    expect(raiseResolution(settled)).toBe(settled);
  });
});
