import { CAR_AXLE, clamp, type CarPose } from '@deliveras/shared';
import { WHEEL_RADIUS } from './car-model.ts';

/** What the wheels and the springs of a car are doing, worked out from how it moves. Angles in radians. */
export interface CarMotion {
  x: number;
  z: number;
  rotY: number;
  /** How far the wheels have rolled. */
  spin: number;
  /** Front wheels, positive to the left. */
  steer: number;
  /** Body, away from the inside of the bend; positive to the left. */
  lean: number;
}

/** No car turns its wheels further than this. */
const MOST_STEER = 0.62;
/** Metres of road over which the driver turns the wheel: positions come in steps of 2 cm. */
const STEERING_DISTANCE = 0.6;
/** Lean per metre per second squared, and how fast the springs give (per second). */
const SPRINGS = { lean: 0.013, rate: 6 } as const;
/** A bigger jump than this is not driving. */
const SNAP_DISTANCE = 4;

export const standing = ({ x, z, rotY }: Pick<CarPose, 'x' | 'z' | 'rotY'>): CarMotion => ({
  x,
  z,
  rotY,
  spin: 0,
  steer: 0,
  lean: 0,
});

/** The motion of a car that got to `pose` in `dt` seconds. */
export function moveOn(before: CarMotion, { x, z, rotY }: CarPose, dt: number): CarMotion {
  const [dx, dz] = [x - before.x, z - before.z];
  if (Math.hypot(dx, dz) > SNAP_DISTANCE) return standing({ x, z, rotY });
  const travelled = -dx * Math.sin(rotY) - dz * Math.cos(rotY);
  const turned = Math.atan2(Math.sin(rotY - before.rotY), Math.cos(rotY - before.rotY));
  const wanted = clamp(Math.atan2(turned * CAR_AXLE * 2, Math.abs(travelled)), -MOST_STEER, MOST_STEER);
  const pull = dt > 0 ? (travelled / dt) * (turned / dt) : 0;
  return {
    x,
    z,
    rotY,
    spin: (before.spin + travelled / WHEEL_RADIUS) % (Math.PI * 2),
    // A car that stands still keeps its wheels as they are.
    steer: before.steer + (wanted - before.steer) * (1 - Math.exp(-Math.abs(travelled) / STEERING_DISTANCE)),
    lean: before.lean + (-pull * SPRINGS.lean - before.lean) * (1 - Math.exp(-dt * SPRINGS.rate)),
  };
}
