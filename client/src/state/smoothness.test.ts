import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isDeviceSlow, isLineSlow, useSmoothness, watchSmoothness } from './smoothness.ts';

describe('watching how smooth the ride is', () => {
  let now: number;
  let onFrame: FrameRequestCallback | undefined;
  let onVisibility: (() => void) | undefined;
  let stop: () => void;

  /** Draws `count` frames, one every `gap` milliseconds. */
  const draw = (count: number, gap: number): void => {
    for (let frame = 0; frame < count; frame += 1) {
      now += gap;
      onFrame?.(now);
    }
  };

  beforeEach(() => {
    now = 5_000;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      onFrame = callback;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => (onFrame = undefined));
    vi.stubGlobal('document', {
      addEventListener: (_: string, listener: () => void) => (onVisibility = listener),
      removeEventListener: () => (onVisibility = undefined),
    });
    stop = watchSmoothness(() => 45);
  });
  afterEach(() => {
    stop();
    vi.unstubAllGlobals();
  });

  it.each([
    [60, 1000 / 60],
    [20, 50],
    [120, 1000 / 120],
  ])('counts %i frames a second', (expected, gap) => {
    draw(expected * 2 + 2, gap);
    expect(useSmoothness.getState()).toEqual({ frames: expected, delay: 45 });
  });

  it('says nothing before the first second is over', () => {
    draw(30, 1000 / 60);
    expect(useSmoothness.getState()).toEqual({ frames: null, delay: null });
  });

  it('notices a single long stop', () => {
    draw(30, 1000 / 60);
    draw(1, 1_500);
    expect(useSmoothness.getState().frames).toBe(15);
  });

  it('does not blame the device for the time the page was out of sight', () => {
    draw(90, 1000 / 60);
    onVisibility?.();
    now += 60_000;
    onVisibility?.();
    draw(62, 1000 / 60);
    expect(useSmoothness.getState().frames).toBe(60);
  });

  it('forgets everything when the ride ends', () => {
    draw(90, 1000 / 60);
    stop();
    expect(useSmoothness.getState()).toEqual({ frames: null, delay: null });
    expect(onFrame).toBeUndefined();
    expect(onVisibility).toBeUndefined();
  });

  it.each([
    [{ frames: 60, delay: 45 }, false, false],
    [{ frames: 30, delay: 200 }, false, false],
    [{ frames: 29, delay: 45 }, true, false],
    [{ frames: 60, delay: 201 }, false, true],
    [{ frames: null, delay: null }, false, false],
  ])('blames the right one for %o', (smoothness, device, line) => {
    expect([isDeviceSlow(smoothness), isLineSlow(smoothness)]).toEqual([device, line]);
  });
});
