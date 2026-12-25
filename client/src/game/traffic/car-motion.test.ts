import { CAR_AXLE, type CarPose } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { WHEEL_RADIUS } from './car-model.ts';
import { moveOn, standing, type CarMotion } from './car-motion.ts';

const DT = 1 / 60;
const pose = (x: number, z: number, rotY: number): CarPose => ({ x, z, rotY, speed: 4, isBraking: false });

/** Drives round a circle at 4 m/s; a positive radius turns left. */
function drive(radius: number, seconds: number): CarMotion {
  let motion = standing({ x: 0, z: 0, rotY: 0 });
  for (let time = DT; time <= seconds; time += DT) {
    const angle = (4 * time) / radius;
    motion = moveOn(motion, pose(radius * (Math.cos(angle) - 1), -radius * Math.sin(angle), angle), DT);
  }
  return motion;
}

describe('moveOn', () => {
  it('rolls the wheels forwards by the distance driven', () => {
    const motion = moveOn(standing({ x: 0, z: 0, rotY: 0 }), pose(0, -0.1, 0), DT);
    expect(motion.spin).toBeCloseTo(0.1 / WHEEL_RADIUS);
    expect(moveOn(motion, pose(0, 0, 0), DT).spin).toBeCloseTo(0);
  });

  it('turns the front wheels as far as the bend asks for, to the side of the bend', () => {
    const angle = Math.atan((CAR_AXLE * 2) / 8);
    expect(drive(8, 2).steer).toBeCloseTo(angle, 1);
    expect(drive(-8, 2).steer).toBeCloseTo(-angle, 1);
  });

  it('leans the body out of the bend, and only a little', () => {
    expect(drive(8, 2).lean).toBeLessThan(-0.01);
    expect(drive(-8, 2).lean).toBeGreaterThan(0.01);
    expect(Math.abs(drive(8, 2).lean)).toBeLessThan(0.05);
  });

  it('keeps the wheels turned while the car waits in the middle of a turn', () => {
    const turning = drive(8, 2);
    const waiting = Array.from({ length: 60 }).reduce<CarMotion>(
      (motion) => moveOn(motion, pose(turning.x, turning.z, turning.rotY), DT),
      turning,
    );
    expect(waiting.steer).toBeCloseTo(turning.steer);
    expect(waiting.lean).toBeCloseTo(0, 2);
  });

  it('starts over when a car is put somewhere else', () => {
    expect(moveOn(drive(8, 2), pose(300, 40, 1), DT)).toEqual(standing({ x: 300, z: 40, rotY: 1 }));
  });
});
