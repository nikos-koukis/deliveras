import { create } from 'zustand';

/** What has to happen before anyone can ride, in the order it is told to the player. */
export const LoadingStage = {
  Engine: 'engine',
  City: 'city',
  Sound: 'sound',
  Surfaces: 'surfaces',
  Picture: 'picture',
} as const;
export type LoadingStage = (typeof LoadingStage)[keyof typeof LoadingStage];

/** Percent of the bar: roughly the size of the download, and the time it takes to draw the city at first. */
const SHARES: Readonly<Record<LoadingStage, number>> = {
  engine: 13,
  city: 10,
  sound: 2,
  surfaces: 50,
  picture: 25,
};
const STAGES = Object.values(LoadingStage);
/** Long enough to see the bar reach the end (milliseconds). */
const FULL_BAR_MS = 400;

interface LoadingState {
  /** From 0 to 1. */
  done: Readonly<Record<LoadingStage, number>>;
  isReady: boolean;
  hasFailed: boolean;
}

export const useLoading = create<LoadingState>()(() => ({
  done: { engine: 0, city: 0, sound: 0, surfaces: 0, picture: 0 },
  isReady: false,
  hasFailed: false,
}));

/** Whole percents, and 100 only when nothing is left to do. */
export const percentOf = (done: LoadingState['done']): number =>
  // A tiny bit more, because thirds and tenths do not quite add up to a whole.
  Math.floor(STAGES.reduce((sum, stage) => sum + done[stage] * SHARES[stage], 1e-6));

export const currentStage = (done: LoadingState['done']): LoadingStage =>
  STAGES.find((stage) => done[stage] < 1) ?? LoadingStage.Picture;

/** The bar never goes back. */
export function reportLoading(stage: LoadingStage, share: number): void {
  useLoading.setState(({ done }) => ({ done: { ...done, [stage]: Math.max(done[stage], Math.min(1, share)) } }));
}

/** Counts downloads: wrap each of the `total` parts of a stage. */
export function countParts(stage: LoadingStage, total: number): <T>(part: Promise<T>) => Promise<T> {
  let arrived = 0;
  return async (part) => {
    const result = await part;
    arrived += 1;
    reportLoading(stage, arrived / total);
    return result;
  };
}

export function finishLoading(): void {
  reportLoading(LoadingStage.Picture, 1);
  setTimeout(() => useLoading.setState({ isReady: true }), FULL_BAR_MS);
}
