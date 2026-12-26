import { hasTouch } from '../input/touch.ts';
import { Quality } from '../state/settings.ts';

export interface QualityLevel {
  maxPixelRatio: number;
  shadowMap: number;
  /** Metres around the rider that get shadows. */
  shadowReach: number;
  /** Ambient occlusion and glow. */
  hasEffects: boolean;
}

/** A phone has few, tiny CSS pixels. With one dot for each, nobody could read a street sign. */
const TOUCH_PIXEL_RATIO = 2;

export const QUALITY_LEVELS: Readonly<Record<Quality, QualityLevel>> = {
  [Quality.High]: {
    maxPixelRatio: hasTouch ? TOUCH_PIXEL_RATIO : 1.5,
    shadowMap: 4096,
    shadowReach: 110,
    hasEffects: true,
  },
  [Quality.Low]: {
    maxPixelRatio: hasTouch ? TOUCH_PIXEL_RATIO : 1,
    shadowMap: 2048,
    shadowReach: 55,
    hasEffects: false,
  },
};
