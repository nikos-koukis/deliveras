import { MAX_SPEED } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import type { DriveInput } from '../../input/controls.ts';
import { forwardSpeed, HANDLING, stepScooter, type ScooterMotion } from './scooter-motion.ts';

const DT = 1 / 60;
const NO_INPUT: DriveInput = { forward: false, back: false, left: false, right: false, brake: false };
const parked = (heading = 0): ScooterMotion => ({ heading, velocityX: 0, velocityZ: 0, lean: 0 });

function ride(motion: ScooterMotion, input: Partial<DriveInput>, seconds: number): ScooterMotion {
  let current = motion;
  for (let step = 0; step < seconds * 60; step += 1) current = stepScooter(current, { ...NO_INPUT, ...input }, DT);
  return current;
}

const slideOf = (motion: ScooterMotion): number =>
  Math.abs(Math.cos(motion.heading) * motion.velocityX - Math.sin(motion.heading) * motion.velocityZ);

describe('stepScooter', () => {
  it('faces the sea at heading 0 and reaches, but never beats, top speed', () => {
    const motion = ride(parked(), { forward: true }, 10);
    expect(motion.velocityZ).toBeLessThan(0);
    expect(motion.velocityX).toBeCloseTo(0);
    expect(forwardSpeed(motion)).toBeGreaterThan(MAX_SPEED * 0.95);
    expect(forwardSpeed(motion)).toBeLessThanOrEqual(MAX_SPEED);
  });

  it('stops by itself, and brakes much faster', () => {
    const fast = ride(parked(), { forward: true }, 5);
    expect(forwardSpeed(ride(fast, {}, 10))).toBeCloseTo(0);
    expect(forwardSpeed(ride(fast, { back: true }, 0.5))).toBeLessThan(forwardSpeed(ride(fast, {}, 0.5)) - 5);
  });

  it('reverses slowly', () => {
    expect(forwardSpeed(ride(parked(), { back: true }, 5))).toBeCloseTo(-HANDLING.maxReverseSpeed);
  });

  it('turns and leans left with A, right with D, but not when parked', () => {
    const fast = ride(parked(), { forward: true }, 2);
    const left = ride(fast, { forward: true, left: true }, 0.4);
    const right = ride(fast, { forward: true, right: true }, 0.4);
    expect(left.heading).toBeGreaterThan(0.2);
    expect(left.lean).toBeGreaterThan(0.1);
    expect(right.heading).toBeCloseTo(-left.heading);
    expect(right.lean).toBeCloseTo(-left.lean);
    expect(ride(parked(), { left: true }, 2).heading).toBe(0);
  });

  it('turns away from what it pushes against, but only under power', () => {
    /** Something solid ahead takes all the speed away after every step. */
    const pressed = (input: Partial<DriveInput>, seconds: number): number => {
      let motion = parked();
      for (let step = 0; step < seconds * 60; step += 1) {
        motion = { ...stepScooter(motion, { ...NO_INPUT, ...input }, DT), velocityX: 0, velocityZ: 0 };
      }
      return motion.heading;
    };
    expect(pressed({ forward: true, left: true }, 1)).toBeGreaterThan(Math.PI / 3);
    expect(pressed({ forward: true, right: true }, 1)).toBeLessThan(-Math.PI / 3);
    // Backing up against a wall swings the tail round, like reversing always does.
    expect(pressed({ back: true, left: true }, 1)).toBeLessThan(-Math.PI / 3);
    expect(pressed({ forward: true }, 1)).toBe(0);
    expect(pressed({ left: true }, 1)).toBe(0);
  });

  it('slides sideways when drifting, then grips again', () => {
    const fast = ride(parked(), { forward: true }, 4);
    const drift = ride(fast, { left: true, brake: true }, 0.5);
    expect(slideOf(drift)).toBeGreaterThan(slideOf(ride(fast, { left: true }, 0.5)) * 2);
    expect(slideOf(ride(drift, { forward: true }, 1))).toBeLessThan(0.1);
  });
});
