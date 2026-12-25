import { Quality } from '../state/settings.ts';

export interface QualityLevel {
  maxPixelRatio: number;
  shadowMap: number;
  /** Metres around the rider that get shadows. */
  shadowReach: number;
  /** Ambient occlusion and glow. */
  hasEffects: boolean;
}

export const QUALITY_LEVELS: Readonly<Record<Quality, QualityLevel>> = {
  [Quality.High]: { maxPixelRatio: 1.5, shadowMap: 4096, shadowReach: 110, hasEffects: true },
  [Quality.Low]: { maxPixelRatio: 1, shadowMap: 2048, shadowReach: 55, hasEffects: false },
};
