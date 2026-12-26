/** Dots per CSS pixel that one reduction takes away, or gives back. */
const STEP = 0.25;
/** After this many reductions the resolution no longer goes back up, so it cannot swing for ever. */
const MAX_REDUCTIONS = 3;

/** How far the resolution has given way, and how often. */
export interface Resolution {
  reduction: number;
  timesReduced: number;
}
export const FULL_RESOLUTION: Resolution = { reduction: 0, timesReduced: 0 };

/**
 * Frames come late: a step down, unless that would leave less than `room` allows.
 *
 * @param room Dots per CSS pixel between the sharpest and the coarsest picture.
 * @example
 * lowerResolution(FULL_RESOLUTION, 1) // { reduction: 0.25, timesReduced: 1 }
 */
export const lowerResolution = (now: Resolution, room: number): Resolution =>
  now.reduction >= room ? now : { reduction: Math.min(room, now.reduction + STEP), timesReduced: now.timesReduced + 1 };

/** Frames come early: a step up, for as long as it has not gone down too often. */
export const raiseResolution = (now: Resolution): Resolution =>
  now.reduction === 0 || now.timesReduced >= MAX_REDUCTIONS
    ? now
    : { ...now, reduction: Math.max(0, now.reduction - STEP) };
