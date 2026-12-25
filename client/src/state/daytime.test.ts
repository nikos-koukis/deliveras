import { DAY_LENGTH_MS } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { createSkyLook, setSkyLook } from '../game/atmosphere/sky-look.ts';
import { Daytime, hourFor } from './daytime.ts';

const CLOCKS = [0, 0.25, 0.5, 0.75].map((share) => share * DAY_LENGTH_MS);

describe('hourFor', () => {
  it('follows the city clock unless the rider picked a sky', () => {
    expect(CLOCKS.map((clock) => hourFor(Daytime.Changing, clock))).toEqual([0, 6, 12, 18]);
  });

  it.each([
    [Daytime.Day, 0],
    [Daytime.Night, 1],
  ])('keeps "%s" whatever the clock says', (daytime, night) => {
    for (const clock of CLOCKS) expect(setSkyLook(createSkyLook(), hourFor(daytime, clock)).night).toBe(night);
  });
});
