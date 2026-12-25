import { MAX_SPEED } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { IDLING, mixFor, runEngine, type Engine } from './engine.ts';

const FRAME = 1 / 60;

/** Rides for a while and returns the engine after every frame. */
function ride(from: Engine, seconds: number, speedAt: (time: number) => number, isPulling: boolean): Engine[] {
  const frames: Engine[] = [];
  let engine = from;
  for (let time = 0; time < seconds; time += FRAME)
    frames.push((engine = runEngine(engine, speedAt(time), isPulling, FRAME)));
  return frames;
}
const pullAway = (): Engine[] => ride(IDLING, 4, (time) => Math.min(MAX_SPEED, time * 5), true);

describe('engine', () => {
  it('keeps idling while the scooter stands', () => {
    const { gear, revs, load } = ride(IDLING, 2, () => 0, false).at(-1)!;
    expect([gear, load]).toEqual([0, 0]);
    expect(revs).toBeCloseTo(IDLING.revs, 5);
    const { idle, run } = mixFor(IDLING);
    expect(idle.volume).toBeGreaterThan(0.1);
    expect(run.volume).toBe(0);
  });

  it('goes up through the gears, and the revs drop at every change', () => {
    const frames = pullAway();
    expect(frames.map(({ gear }) => gear).filter((gear, index, all) => gear !== all[index - 1])).toEqual([0, 1, 2, 3]);
    for (let gear = 1; gear <= 3; gear += 1) {
      const change = frames.findIndex((frame) => frame.gear === gear);
      expect(frames[change + 8]!.revs).toBeLessThan(frames[change - 1]!.revs);
    }
    expect(mixFor(frames.at(-1)!).idle.volume).toBeCloseTo(0, 5);
  });

  it('never leaves the range in which the recordings still sound like an engine', () => {
    const slowDown = (time: number): number => Math.max(0, MAX_SPEED - time * 6);
    for (const engine of [...pullAway(), ...ride(pullAway().at(-1)!, 4, slowDown, false)]) {
      const { idle, run } = mixFor(engine);
      if (idle.volume > 0.05) expect(idle.rate).toBeLessThan(2.2);
      if (run.volume > 0.05) expect(run.rate).toBeGreaterThan(0.29);
      expect(run.rate).toBeLessThan(1.2);
    }
  });

  it('runs down smoothly without gas, back to idling', () => {
    const frames = ride(pullAway().at(-1)!, 5, (time) => Math.max(0, MAX_SPEED - time * 5), false);
    // Changing down by itself would make a coasting engine howl.
    for (const [index, { revs }] of frames.entries())
      if (index > 0) expect(revs).toBeLessThanOrEqual(frames[index - 1]!.revs);
    expect(frames.at(-1)!.revs).toBeCloseTo(IDLING.revs, 1);
    expect(mixFor(frames[60]!).run.volume).toBeLessThan(mixFor(pullAway().at(-1)!).run.volume);
  });

  it('changes down when there is gas again at a low speed', () => {
    const coasting = ride(pullAway().at(-1)!, 2, () => 5, false).at(-1)!;
    expect(coasting.gear).toBe(3);
    const pulling = ride(coasting, 0.5, () => 5, true).at(-1)!;
    expect(pulling.gear).toBeLessThan(3);
    expect(pulling.revs).toBeGreaterThan(coasting.revs);
  });

  it('sounds the same backwards', () => {
    expect(runEngine(IDLING, -3, true, FRAME)).toEqual(runEngine(IDLING, 3, true, FRAME));
  });
});
