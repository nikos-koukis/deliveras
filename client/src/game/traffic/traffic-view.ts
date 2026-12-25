import type { CarPose, TrafficFrame } from '@deliveras/shared';
import { lerpAngle } from '../math.ts';
import { remember, spanAt } from '../timeline.ts';

/** Cars are drawn this far in the past, so there is nearly always a newer frame to move towards. */
export const TRAFFIC_DELAY_MS = 180;
/** After a gap in the messages cars roll on for at most this share of a step. */
const MAX_OVERSHOOT = 1.6;
/** A bigger jump than this is not driving. */
const SNAP_DISTANCE = 12;

/** Oldest first. */
let frames: readonly TrafficFrame[] = [];

export function pushTraffic(frame: TrafficFrame): void {
  frames = remember(frames, frame);
}

export function clearTraffic(): void {
  frames = [];
}

export const carCount = (): number => frames.at(-1)?.cars.length ?? 0;

/** Writes where car `index` is at `now` (server time) into `out`. */
export function carAt(index: number, now: number, out: CarPose): CarPose | null {
  const span = spanAt(frames, now - TRAFFIC_DELAY_MS, MAX_OVERSHOOT);
  const to = (span?.to ?? frames.at(-1))?.cars[index];
  if (!to) return null;
  const from = span?.from.cars[index];
  Object.assign(out, to);
  if (!span || !from || Math.hypot(to.x - from.x, to.z - from.z) > SNAP_DISTANCE) return out;
  const { share } = span;
  out.x = from.x + (to.x - from.x) * share;
  out.z = from.z + (to.z - from.z) * share;
  out.rotY = lerpAngle(from.rotY, to.rotY, share);
  return out;
}
