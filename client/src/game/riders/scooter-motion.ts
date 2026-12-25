import { clamp, MAX_SPEED } from '@deliveras/shared';
import type { DriveInput } from '../../input/controls.ts';

/** Arcade handling: the scooter never falls over, it only slides a little. */
export const HANDLING = {
  acceleration: 9,
  reverseAcceleration: 6,
  maxReverseSpeed: 4,
  brakeDeceleration: 20,
  /** Handbrake (Space): slows less than S, but lets the back wheel go. */
  driftDeceleration: 9,
  coastDeceleration: 3.2,
  steerRate: 2.5,
  driftSteerRate: 3.5,
  /** Below this speed the steering fades out, so the scooter cannot spin on the spot. */
  fullSteerSpeed: 4.5,
  /** Steering left while pushing on at any speed. Nose to nose with a car or a wall, it turns the scooter away. */
  leastSteerUnderPower: 0.55,
  /** How fast sideways sliding dies out (per second). */
  grip: 11,
  driftGrip: 2.2,
  maxLean: 0.5,
  leanRate: 8,
} as const;

export interface ScooterMotion {
  /** 0 faces the sea (-z); positive turns left. */
  heading: number;
  velocityX: number;
  velocityZ: number;
  /** Visual roll into the turn, positive to the left. */
  lean: number;
}

export function forwardSpeed({ heading, velocityX, velocityZ }: ScooterMotion): number {
  return -Math.sin(heading) * velocityX - Math.cos(heading) * velocityZ;
}

function approachZero(value: number, amount: number): number {
  return Math.abs(value) <= amount ? 0 : value - Math.sign(value) * amount;
}

function nextSpeed(speed: number, input: DriveInput, dt: number): number {
  const { forward, back, brake } = input;
  if (brake) return approachZero(speed, HANDLING.driftDeceleration * dt);
  if (forward === back) return approachZero(speed, HANDLING.coastDeceleration * dt);
  if (forward) {
    const rate = speed < 0 ? HANDLING.brakeDeceleration : HANDLING.acceleration * (1.15 - speed / MAX_SPEED);
    return Math.min(speed + rate * dt, MAX_SPEED);
  }
  const rate = speed > 0 ? HANDLING.brakeDeceleration : HANDLING.reverseAcceleration;
  return Math.max(speed - rate * dt, -HANDLING.maxReverseSpeed);
}

/** Advances the scooter by one physics step. Collisions are applied by the caller afterwards. */
export function stepScooter(motion: ScooterMotion, input: DriveInput, dt: number): ScooterMotion {
  const speed = nextSpeed(forwardSpeed(motion), input, dt);
  const steer = Number(input.left) - Number(input.right);
  const isDrifting = input.brake && Math.abs(speed) > HANDLING.fullSteerSpeed;

  const rolling = clamp(speed / HANDLING.fullSteerSpeed, -1, 1);
  const isUnderPower = speed > 0 ? input.forward : input.back;
  const authority = isUnderPower
    ? Math.sign(speed) * Math.max(Math.abs(rolling), HANDLING.leastSteerUnderPower)
    : rolling;
  // Tighter at town speed, calmer flat out.
  const stability = 1 - 0.4 * Math.max(0, speed / MAX_SPEED);
  const steerRate = isDrifting ? HANDLING.driftSteerRate : HANDLING.steerRate;
  const heading = motion.heading + steer * steerRate * authority * stability * dt;

  const [forwardX, forwardZ] = [-Math.sin(heading), -Math.cos(heading)];
  const along = motion.velocityX * forwardX + motion.velocityZ * forwardZ;
  const keep = Math.exp(-(isDrifting ? HANDLING.driftGrip : HANDLING.grip) * dt);
  const slideX = (motion.velocityX - along * forwardX) * keep;
  const slideZ = (motion.velocityZ - along * forwardZ) * keep;

  const targetLean = steer * HANDLING.maxLean * Math.max(0, rolling) * (0.5 + (0.5 * Math.max(0, speed)) / MAX_SPEED);
  return {
    heading,
    velocityX: forwardX * speed + slideX,
    velocityZ: forwardZ * speed + slideZ,
    lean: motion.lean + (targetLean - motion.lean) * (1 - Math.exp(-HANDLING.leanRate * dt)),
  };
}
