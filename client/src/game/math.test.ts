import { describe, expect, it } from 'vitest';
import { bearingOffset, easing, headingToBearing, lerpAngle, wrapAngle } from './math.ts';

describe('angles', () => {
  it('wrap to (-π, π]', () => {
    expect(wrapAngle(3 * Math.PI)).toBeCloseTo(Math.PI);
    expect(wrapAngle(-Math.PI / 2 - 4 * Math.PI)).toBeCloseTo(-Math.PI / 2);
  });

  it('interpolate across the ±π seam instead of spinning round', () => {
    expect(wrapAngle(lerpAngle(3.1, -3.1, 0.5))).toBeCloseTo(Math.PI);
  });
});

describe('easing', () => {
  it('covers the same distance at 30 and 120 fps', () => {
    const ease = (fps: number): number => {
      let value = 0;
      for (let frame = 0; frame < fps; frame += 1) value += (1 - value) * easing(5, 1 / fps);
      return value;
    };
    expect(ease(30)).toBeCloseTo(ease(120), 6);
  });
});

describe('compass', () => {
  it('reads 0 towards the sea and 180 towards the castle', () => {
    expect(headingToBearing(0)).toBeCloseTo(0);
    expect(headingToBearing(Math.PI)).toBeCloseTo(180);
    expect(headingToBearing(-Math.PI / 2)).toBeCloseTo(90);
  });

  it('puts marks on the correct side of the needle', () => {
    expect(bearingOffset(90, 0)).toBe(-90);
    expect(bearingOffset(350, 0)).toBe(10);
    expect(bearingOffset(0, 180)).toBe(180);
  });
});
