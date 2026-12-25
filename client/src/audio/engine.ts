import { clamp, MAX_SPEED } from '@deliveras/shared';

/** What the engine of a scooter is doing. `revs` counts bangs per second, `load` goes from 0 (coasting) to 1 (full gas). */
export interface Engine {
  gear: number;
  revs: number;
  load: number;
}

/** How to play the two recordings, and where to cut the treble (Hz). */
export interface EngineMix {
  idle: { rate: number; volume: number };
  run: { rate: number; volume: number };
  cutoff: number;
}

/** The speed at which each of the four gears is used up (m/s). */
const GEARS = [4.5, 8.5, 12.5, MAX_SPEED];
/** Bangs per second. Under gas the clutch slips instead of letting the engine drop to idle. */
const REVS = { idle: 13, pullingAway: 27, top: 66 } as const;
/** Bangs per second in the recordings. */
const RECORDED = { idle: 12.6, run: 60 } as const;
/** Between these revs the sound of idling makes way for the sound of riding. */
const HANDOVER = { from: 18, to: 28 } as const;
/** How quickly revs and gas follow (per second). */
const FOLLOW = { revs: 9, load: 7 } as const;
/** Gas after slowing down: change down until the engine has something to pull with. */
const KICK_DOWN = 0.7;
const STANDING = 0.6;
const VOLUME = { idle: 0.3, coasting: 0.3, pulling: 0.62 } as const;
const CUTOFF = { coasting: 2_000, pulling: 5_200 } as const;

export const IDLING: Engine = { gear: 0, revs: REVS.idle, load: 0 };

function pickGear(gear: number, pace: number, isPulling: boolean): number {
  if (pace < STANDING) return 0;
  if (pace > GEARS[gear]!) return Math.min(gear + 1, GEARS.length - 1);
  // Without gas it stays in gear and the revs simply run down.
  return gear > 0 && isPulling && pace < GEARS[gear - 1]! * KICK_DOWN ? gear - 1 : gear;
}

/** The engine `dt` seconds later, at this speed (m/s) and with or without gas. */
export function runEngine(engine: Engine, speed: number, isPulling: boolean, dt: number): Engine {
  const pace = Math.abs(speed);
  const gear = pickGear(engine.gear, pace, isPulling);
  const wanted = Math.max(isPulling ? REVS.pullingAway : REVS.idle, (pace / GEARS[gear]!) * REVS.top);
  const follow = (from: number, to: number, rate: number): number => from + (to - from) * (1 - Math.exp(-rate * dt));
  return {
    gear,
    revs: follow(engine.revs, wanted, FOLLOW.revs),
    load: follow(engine.load, Number(isPulling), FOLLOW.load),
  };
}

export function mixFor({ revs, load }: Engine): EngineMix {
  const riding = clamp((revs - HANDOVER.from) / (HANDOVER.to - HANDOVER.from), 0, 1);
  const between = ({ coasting, pulling }: { coasting: number; pulling: number }): number =>
    coasting + (pulling - coasting) * load;
  // Sine and cosine keep the loudness even while one sound makes way for the other.
  return {
    idle: { rate: revs / RECORDED.idle, volume: VOLUME.idle * Math.cos((riding * Math.PI) / 2) },
    run: { rate: revs / RECORDED.run, volume: between(VOLUME) * Math.sin((riding * Math.PI) / 2) },
    cutoff: between(CUTOFF),
  };
}
