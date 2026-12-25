import { hourFor } from './daytime.ts';
import { useSettings } from './settings.ts';

/** Server clock minus this computer's clock, in milliseconds. 0 until the first traffic message. */
let offset = 0;
/** A difference this big is a real correction, not network jitter. */
const JUMP_MS = 1_000;
const JITTER_SHARE = 0.05;

/** Follows the server clock. Messages arrive a little early or late, so small errors are eased out. */
export function syncClock(serverMs: number): void {
  const error = serverMs - cityNow();
  offset += Math.abs(error) > JUMP_MS ? error : error * JITTER_SHARE;
}

/** `Date.now()` only counts whole milliseconds, which shows as uneven steps at 120 frames per second. */
export const cityNow = (): number => performance.timeOrigin + performance.now() + offset;

/** `?ora=21.5` freezes any hour while developing, whatever the settings say. It only changes this browser's sky. */
const pinnedHour = import.meta.env.DEV ? Number.parseFloat(new URLSearchParams(location.search).get('ora') ?? '') : NaN;

export const cityHour = (): number =>
  Number.isFinite(pinnedHour) ? pinnedHour : hourFor(useSettings.getState().daytime, cityNow());
