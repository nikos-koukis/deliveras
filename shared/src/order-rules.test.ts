import { describe, expect, it } from 'vitest';
import {
  basePayCents,
  formatEuros,
  heatAfter,
  heatDurationMs,
  integrityLoss,
  ORDER_TUNING,
  tipCents,
} from './order-rules.js';

describe('heat', () => {
  it('goes from 100 to 0 over the ride and never below', () => {
    const duration = heatDurationMs(400);
    expect(heatAfter(0, duration)).toBe(100);
    expect(heatAfter(duration / 2, duration)).toBe(50);
    expect(heatAfter(duration, duration)).toBe(0);
    expect(heatAfter(duration * 3, duration)).toBe(0);
  });

  it('gives longer rides more time', () => {
    expect(heatDurationMs(800)).toBeGreaterThan(heatDurationMs(200));
  });
});

describe('integrityLoss', () => {
  it('ignores scrapes, grows with impact and is capped', () => {
    expect(integrityLoss(ORDER_TUNING.minCrashImpact - 0.1)).toBe(0);
    expect(integrityLoss(6)).toBeGreaterThan(0);
    expect(integrityLoss(12)).toBeGreaterThan(integrityLoss(6));
    expect(integrityLoss(1_000)).toBe(ORDER_TUNING.maxIntegrityLoss);
  });

  it('ignores impacts that are not numbers', () => {
    expect(integrityLoss(Number.NaN)).toBe(0);
    expect(integrityLoss(-5)).toBe(0);
  });
});

describe('pay', () => {
  it('pays more for longer rides, in whole cents', () => {
    expect(basePayCents(0)).toBe(ORDER_TUNING.basePayCents);
    expect(basePayCents(333)).toBeGreaterThan(basePayCents(100));
    expect(Number.isInteger(basePayCents(333))).toBe(true);
  });

  it('tips fully for hot, intact food and nothing for cold or crushed food', () => {
    expect(tipCents(100, 100)).toBe(ORDER_TUNING.maxTipCents);
    expect(tipCents(50, 50)).toBe(Math.round(ORDER_TUNING.maxTipCents / 4));
    expect(tipCents(0, 100)).toBe(0);
    expect(tipCents(100, 0)).toBe(0);
  });

  it('formats euros the Greek way', () => {
    expect(formatEuros(1250)).toBe('12,50 €');
    expect(formatEuros(0)).toBe('0,00 €');
  });
});
