import { hourAt } from '@deliveras/shared';

/** What the sky does: follow the shared city clock, or stay as it is. */
export const Daytime = { Changing: 'changing', Day: 'day', Night: 'night' } as const;
export type Daytime = (typeof Daytime)[keyof typeof Daytime];

const FIXED_HOURS = { [Daytime.Day]: 12, [Daytime.Night]: 22 } as const;

export const hourFor = (daytime: Daytime, clockMs: number): number =>
  daytime === Daytime.Changing ? hourAt(clockMs) : FIXED_HOURS[daytime];
