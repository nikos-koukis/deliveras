import { clamp, distance, MAX_SPEED, type Bounds, type MovePayload } from '@deliveras/shared';

/** Headroom over the real top speed, for timer jitter. */
const SPEED_TOLERANCE = 1.3;
/** A client that lagged for a few seconds may catch up by this much at once. */
const MAX_CATCH_UP_SECONDS = 5;

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Untrusted message → move, or `null` when it is malformed. Positions are kept in bounds. */
export function parseMove(message: unknown, bounds: Bounds): MovePayload | null {
  if (!isRecord(message)) return null;
  const { x, z, rotY, speed } = message;
  if (!isFiniteNumber(x) || !isFiniteNumber(z) || !isFiniteNumber(rotY) || !isFiniteNumber(speed)) return null;
  return {
    x: clamp(x, bounds.minX, bounds.maxX),
    z: clamp(z, bounds.minZ, bounds.maxZ),
    rotY,
    speed: clamp(speed, -MAX_SPEED * SPEED_TOLERANCE, MAX_SPEED * SPEED_TOLERANCE),
  };
}

export function parseImpact(message: unknown): number {
  return isRecord(message) && isFiniteNumber(message.impact) ? clamp(message.impact, 0, MAX_SPEED * 2) : 0;
}

export function parseField(message: unknown, field: string): unknown {
  return isRecord(message) ? message[field] : undefined;
}

/**
 * Stops teleporting: riders earn a distance allowance as time passes and spend it by moving.
 * A saved-up allowance absorbs lag bursts, which a per-message limit would punish.
 */
export class MovementBudget {
  private metres = MAX_SPEED;
  private updatedAt: number;

  constructor(now: number) {
    this.updatedAt = now;
  }

  /** Returns false when the jump is further than the scooter could have gone. */
  spend(now: number, fromX: number, fromZ: number, toX: number, toZ: number): boolean {
    const earned = ((now - this.updatedAt) / 1000) * MAX_SPEED * SPEED_TOLERANCE;
    this.metres = Math.min(this.metres + earned, MAX_SPEED * SPEED_TOLERANCE * MAX_CATCH_UP_SECONDS);
    this.updatedAt = now;
    const cost = distance(fromX, fromZ, toX, toZ);
    if (cost > this.metres) return false;
    this.metres -= cost;
    return true;
  }
}
