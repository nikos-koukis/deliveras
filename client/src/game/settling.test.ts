import { describe, expect, it } from 'vitest';
import { NOTHING_DRAWN, settle, settledShare } from './settling.ts';

/** How many frames it takes until the picture counts as steady. */
function framesUntilReady(gap: (frame: number) => number): number {
  let state = NOTHING_DRAWN;
  for (let frame = 1; frame < 1_000; frame += 1) {
    state = settle(state, gap(frame));
    if (settledShare(state) === 1) return frame;
  }
  return Infinity;
}

describe('settling', () => {
  it('waits for the slow first frames to be over', () => {
    const quick = framesUntilReady(() => 0.016);
    expect(quick).toBeGreaterThan(3);
    // Two slow frames, one quick one that proves nothing, and another slow one.
    expect(framesUntilReady((frame) => ([1, 2, 4].includes(frame) ? 0.6 : 0.016))).toBe(4 + quick);
  });

  it('lets slow computers in too', () => {
    expect(framesUntilReady(() => 0.4)).toBeLessThan(60);
  });
});
