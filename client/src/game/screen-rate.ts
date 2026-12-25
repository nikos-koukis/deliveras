const MEASURED_FRAMES = 40;
/** Milliseconds. 60 Hz screens need 16.7 and 120 Hz screens 8.3. */
const FAST_FRAME = 12;

let isFast = false;

/**
 * Whether these gaps between frames (milliseconds) come from a screen faster than 60 Hz.
 * Goes by the lower quartile: loading makes many frames late, and a late one makes the next look early.
 */
export function looksFast(gaps: readonly number[]): boolean {
  const quartile = gaps.toSorted((a, b) => a - b)[Math.floor(gaps.length / 4)];
  return quartile !== undefined && quartile < FAST_FRAME;
}

/**
 * Finds out how fast this screen is. Call it before the 3D scene loads: once the scene is
 * running, a slow graphics card looks just like a slow screen.
 */
export function measureScreen(): void {
  const times: number[] = [];
  const onFrame = (now: number): void => {
    times.push(now);
    if (times.length < MEASURED_FRAMES) requestAnimationFrame(onFrame);
    else isFast = looksFast(times.slice(1).map((time, index) => time - times[index]!));
  };
  requestAnimationFrame(onFrame);
}

export const isFastScreen = (): boolean => isFast;
