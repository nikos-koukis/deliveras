import { describe, expect, it } from 'vitest';
import { looksFast } from './screen-rate.ts';

const repeat = (gap: number, times: number): number[] => Array.from({ length: times }, () => gap);

describe('screen rate', () => {
  it('tells 120 Hz from 60 Hz', () => {
    expect(looksFast(repeat(8.3, 39))).toBe(true);
    expect(looksFast(repeat(16.7, 39))).toBe(false);
  });

  it('is not fooled by frames that loading made late', () => {
    expect(looksFast([...repeat(8.3, 20), ...repeat(25, 19)])).toBe(true);
    // A late frame on a 60 Hz screen is followed by one that looks early.
    expect(looksFast([...repeat(16.7, 31), ...repeat(26, 4), ...repeat(7.4, 4)])).toBe(false);
  });

  it('assumes a normal screen until it knows better', () => {
    expect(looksFast([])).toBe(false);
  });
});
