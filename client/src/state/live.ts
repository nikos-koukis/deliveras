import type { Pose } from '@deliveras/shared';

export interface LivePose extends Pose {
  speed: number;
}

/** Another rider, as the server last reported them. */
export interface SeenPose extends LivePose {
  /** `performance.now()` when the report arrived. */
  clock: number;
}

/**
 * Values that change every frame. They stay out of React state on purpose:
 * the render loop reads and writes them directly, with no re-renders.
 */
export const live = {
  /** The local rider, as simulated on this machine. */
  me: { x: 0, z: 0, rotY: 0, speed: 0 } as LivePose,
  /** Last server position of every other rider; the scene glides from one to the next. */
  others: new Map<string, SeenPose>(),
  /** Rider id → `performance.now()` of their latest honk. */
  honkedAt: new Map<string, number>(),
  /** Set when the server moved us; the scooter consumes it on the next physics step. */
  correction: null as Pose | null,
};
