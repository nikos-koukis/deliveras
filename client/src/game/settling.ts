/**
 * The first pictures of the city take long: the graphics card gets all shapes, photographs and
 * shaders with them. Riding starts once some frames in a row came in time.
 */
export interface Settling {
  /** Frames in a row that came in time. */
  smooth: number;
  drawn: number;
}

/** Seconds. Anything longer still has first-time work in it. */
const SMOOTH_FRAME = 0.1;
const SMOOTH_FRAMES = 10;
/** A computer that never gets there may play all the same. */
const MOST_FRAMES = 45;

export const NOTHING_DRAWN: Settling = { smooth: 0, drawn: 0 };

/** One more frame, `seconds` after the one before. */
export const settle = ({ smooth, drawn }: Settling, seconds: number): Settling => ({
  smooth: seconds < SMOOTH_FRAME ? smooth + 1 : 0,
  drawn: drawn + 1,
});

/** 1 once the picture is steady. */
export const settledShare = ({ smooth, drawn }: Settling): number =>
  Math.min(1, Math.max(smooth / SMOOTH_FRAMES, drawn / MOST_FRAMES));
