import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  countParts,
  currentStage,
  finishLoading,
  LoadingStage,
  percentOf,
  reportLoading,
  useLoading,
} from './loading.ts';

const percent = (): number => percentOf(useLoading.getState().done);

describe('loading', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useLoading.setState(useLoading.getInitialState());
  });
  afterEach(() => vi.useRealTimers());

  it('starts at 0 and names the first thing that is not done', () => {
    expect(percent()).toBe(0);
    reportLoading(LoadingStage.City, 1);
    expect(currentStage(useLoading.getState().done)).toBe(LoadingStage.Engine);
    reportLoading(LoadingStage.Engine, 1);
    expect(currentStage(useLoading.getState().done)).toBe(LoadingStage.Sound);
  });

  it('moves with every part that arrives, whatever the order', async () => {
    const part = countParts(LoadingStage.Surfaces, 4);
    const seen: number[] = [];
    for (const name of ['b', 'a', 'd', 'c']) {
      expect(await part(Promise.resolve(name))).toBe(name);
      seen.push(percent());
    }
    expect(seen).toEqual([12, 25, 37, 50]);
  });

  it('does not count a part that failed', async () => {
    await expect(countParts(LoadingStage.City, 2)(Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    expect(percent()).toBe(0);
  });

  it('never goes back', () => {
    reportLoading(LoadingStage.Picture, 0.8);
    reportLoading(LoadingStage.Picture, 0.2);
    expect(percent()).toBe(20);
  });

  it('shows 100 only when everything is done, and is ready a moment later', async () => {
    for (const stage of [LoadingStage.Engine, LoadingStage.City, LoadingStage.Sound]) reportLoading(stage, 1);
    const part = countParts(LoadingStage.Surfaces, 3);
    for (let index = 0; index < 3; index += 1) await part(Promise.resolve());
    reportLoading(LoadingStage.Picture, 0.99);
    expect(percent()).toBe(99);
    finishLoading();
    expect(percent()).toBe(100);
    expect(useLoading.getState().isReady).toBe(false);
    vi.runAllTimers();
    expect(useLoading.getState().isReady).toBe(true);
  });
});
