import type { SignalGroup } from './world.js';

export const Light = { Green: 'green', Yellow: 'yellow', Red: 'red' } as const;
export type Light = (typeof Light)[keyof typeof Light];

const GREEN_MS = 14_000;
const YELLOW_MS = 3_000;
/** Everyone waits this long, so the junction empties before the other side goes. */
const ALL_RED_MS = 2_000;
const HALF_CYCLE_MS = GREEN_MS + YELLOW_MS + ALL_RED_MS;
const CYCLE_MS = HALF_CYCLE_MS * 2;
/** Neighbouring junctions do not all change at the same moment. */
const STAGGER_MS = 7_000;

/** The light a signal shows. Pure, so the server and every client agree without sending it. */
export function lightAt(clockMs: number, junction: number, group: SignalGroup): Light {
  const time = (clockMs + junction * STAGGER_MS + group * HALF_CYCLE_MS) % CYCLE_MS;
  if (time < GREEN_MS) return Light.Green;
  return time < GREEN_MS + YELLOW_MS ? Light.Yellow : Light.Red;
}
