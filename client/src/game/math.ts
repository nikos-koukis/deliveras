const TURN = Math.PI * 2;

/** Wraps an angle to (-π, π]. */
export function wrapAngle(angle: number): number {
  const wrapped = ((angle % TURN) + TURN) % TURN;
  return wrapped > Math.PI ? wrapped - TURN : wrapped;
}

/**
 * Lerp factor that eases at the same speed at any frame rate.
 *
 * @example
 * position.lerp(target, easing(10, delta))
 */
export function easing(rate: number, delta: number): number {
  return 1 - Math.exp(-rate * delta);
}

/** Interpolates angles along the shorter way round. */
export function lerpAngle(from: number, to: number, t: number): number {
  return from + wrapAngle(to - from) * t;
}

/** Heading in radians → compass bearing in degrees: 0 = sea, 90 = right of it, 180 = castle. */
export function headingToBearing(rotY: number): number {
  return ((((-rotY * 180) / Math.PI) % 360) + 360) % 360;
}

/** Signed degrees from the bearing you face to a mark, in (-180, 180]. */
export function bearingOffset(bearing: number, mark: number): number {
  const offset = (((mark - bearing) % 360) + 360) % 360;
  return offset > 180 ? offset - 360 : offset;
}

/**
 * three.js measures the view from top to bottom, so an upright phone shows only a slit of the street.
 * Widens that angle (degrees) until at least `leastAcross` fit from side to side.
 *
 * @example
 * fitViewAngle(58, 390 / 844, 50) // 90
 */
export function fitViewAngle(angle: number, aspect: number, leastAcross: number): number {
  const needed = 2 * Math.atan(Math.tan((leastAcross * Math.PI) / 360) / aspect);
  return Math.max(angle, (needed * 180) / Math.PI);
}

/** A turn about the vertical axis as the quaternion Rapier wants. */
export const toRotation = (rotY: number): { x: number; y: number; z: number; w: number } => ({
  x: 0,
  y: Math.sin(rotY / 2),
  z: 0,
  w: Math.cos(rotY / 2),
});
