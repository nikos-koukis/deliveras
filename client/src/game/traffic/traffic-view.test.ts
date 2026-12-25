import type { CarPose } from '@deliveras/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { carAt, carCount, clearTraffic, pushTraffic, TRAFFIC_DELAY_MS } from './traffic-view.ts';

const car = (x: number, rotY = 0): CarPose => ({ x, z: 0, rotY, speed: 10, isBraking: false });
const at = (clock: number): CarPose | null => carAt(0, clock + TRAFFIC_DELAY_MS, car(0));

describe('traffic view', () => {
  beforeEach(clearTraffic);

  it('has no cars before the first message', () => {
    expect(carCount()).toBe(0);
    expect(at(0)).toBeNull();
  });

  it('glides between the last two frames', () => {
    pushTraffic({ clock: 1_000, cars: [car(0)] });
    pushTraffic({ clock: 1_100, cars: [car(1)] });
    expect(at(1_000)?.x).toBeCloseTo(0);
    expect(at(1_050)?.x).toBeCloseTo(0.5);
    expect(at(1_100)?.x).toBeCloseTo(1);
  });

  it('moves evenly while messages keep coming, without waiting for the next one', () => {
    const seen: number[] = [];
    for (let message = 0; message < 12; message += 1) {
      pushTraffic({ clock: message * 100, cars: [car(message)] });
      // What the screen asks for until the next message arrives.
      for (let ms = 0; ms < 100; ms += 10) seen.push(carAt(0, message * 100 + ms, car(0))!.x);
    }
    const steps = seen.slice(30).map((x, index) => x - seen[index + 29]!);
    for (const step of steps) expect(step).toBeCloseTo(0.1);
  });

  it('turns the short way round', () => {
    pushTraffic({ clock: 0, cars: [car(0, 3)] });
    pushTraffic({ clock: 100, cars: [car(0, -3)] });
    expect(Math.cos(at(50)!.rotY)).toBeCloseTo(-1);
  });

  it('stops guessing when messages stop, and jumps when a car is moved', () => {
    pushTraffic({ clock: 0, cars: [car(0)] });
    pushTraffic({ clock: 100, cars: [car(1)] });
    expect(at(60_000)?.x).toBeLessThan(2);
    pushTraffic({ clock: 200, cars: [car(300)] });
    expect(at(150)?.x).toBe(300);
  });
});
