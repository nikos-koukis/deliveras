import { describe, expect, it } from 'vitest';
import { needsHomeScreen } from './home-screen.ts';

const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
const MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15';

describe('the Home Screen hint', () => {
  it('is for iPhones that show the page inside the browser', () => {
    expect(needsHomeScreen({ userAgent: IPHONE, isFromIcon: false })).toBe(true);
  });

  it('is gone once the game was opened from its icon', () => {
    expect(needsHomeScreen({ userAgent: IPHONE, isFromIcon: true })).toBe(false);
  });

  it.each([ANDROID, MAC, ''])('is not for %j', (userAgent) => {
    expect(needsHomeScreen({ userAgent, isFromIcon: false })).toBe(false);
  });
});
