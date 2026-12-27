import { create } from 'zustand';

/** Tells a slow device from a slow connection. */
interface Smoothness {
  /** Drawn in the last second. `null` before the first one is over. */
  frames: number | null;
  /** Milliseconds to the server and back. `null` without a connection. */
  delay: number | null;
}

const UNKNOWN: Smoothness = { frames: null, delay: null };
export const useSmoothness = create<Smoothness>()(() => UNKNOWN);

const SECOND = 1_000;
/** Fewer frames, or a longer delay (milliseconds), can be felt during the ride. */
const FEW_FRAMES = 30;
const LONG_DELAY = 200;

export const isDeviceSlow = ({ frames }: Smoothness): boolean => frames !== null && frames < FEW_FRAMES;
export const isLineSlow = ({ delay }: Smoothness): boolean => delay !== null && delay > LONG_DELAY;

/**
 * Counts frames and asks for the delay, once a second, until the returned function is called.
 *
 * @example
 * useEffect(() => watchSmoothness(askDelay), []);
 */
export function watchSmoothness(askDelay: () => number | null): () => void {
  let request = 0;
  let frames = 0;
  let since: number | null = null;
  const onFrame = (now: number): void => {
    since ??= now;
    if (now - since >= SECOND) {
      useSmoothness.setState({ frames: Math.round((frames * SECOND) / (now - since)), delay: askDelay() });
      [frames, since] = [0, now];
    }
    frames += 1;
    request = requestAnimationFrame(onFrame);
  };
  // Nothing is drawn while the page is out of sight, and that says nothing about the device.
  const startOver = (): void => {
    [frames, since] = [0, null];
  };
  document.addEventListener('visibilitychange', startOver);
  request = requestAnimationFrame(onFrame);
  return () => {
    cancelAnimationFrame(request);
    document.removeEventListener('visibilitychange', startOver);
    useSmoothness.setState(UNKNOWN);
  };
}
