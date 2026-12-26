import { hasTouch } from '../input/touch.ts';
import { Quality } from '../state/settings.ts';

export interface QualityLevel {
  maxPixelRatio: number;
  /** Resolution is what the picture costs most, so it is what gives way when frames come late. Never below this. */
  minPixelRatio: number;
  shadowMap: number;
  /** Metres around the rider that get shadows. */
  shadowReach: number;
  /** Ambient occlusion and glow. */
  hasEffects: boolean;
}

/** A phone has few, tiny CSS pixels. With one dot for each, nobody could read a street sign. */
const TOUCH_PIXEL_RATIOS = { high: { min: 1.5, max: 2.5 }, low: { min: 1, max: 2 } } as const;

export const QUALITY_LEVELS: Readonly<Record<Quality, QualityLevel>> = {
  [Quality.High]: {
    maxPixelRatio: hasTouch ? TOUCH_PIXEL_RATIOS.high.max : 1.5,
    minPixelRatio: hasTouch ? TOUCH_PIXEL_RATIOS.high.min : 1,
    shadowMap: 4096,
    shadowReach: 110,
    hasEffects: true,
  },
  [Quality.Low]: {
    maxPixelRatio: hasTouch ? TOUCH_PIXEL_RATIOS.low.max : 1,
    minPixelRatio: hasTouch ? TOUCH_PIXEL_RATIOS.low.min : 1,
    shadowMap: 2048,
    shadowReach: 55,
    hasEffects: false,
  },
};
