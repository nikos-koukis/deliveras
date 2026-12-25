import { MAX_SPEED } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { MovementBudget, parseImpact, parseMove } from './movement.ts';

const BOUNDS = { minX: -100, maxX: 100, minZ: -50, maxZ: 50 };

describe('parseMove', () => {
  it('accepts a normal move', () => {
    const move = { x: 1, z: 2, rotY: 3, speed: 4 };
    expect(parseMove(move, BOUNDS)).toEqual(move);
  });

  it('keeps riders inside the city and under a sane speed', () => {
    const move = parseMove({ x: 9_999, z: -9_999, rotY: 0, speed: 9_999 }, BOUNDS);
    expect(move).toMatchObject({ x: 100, z: -50 });
    expect(move!.speed).toBeLessThan(MAX_SPEED * 2);
  });

  it.each([
    null,
    undefined,
    'x',
    [],
    {},
    { x: 1, z: 2, rotY: 3 },
    { x: Number.NaN, z: 0, rotY: 0, speed: 0 },
    { x: '1', z: 0, rotY: 0, speed: 0 },
  ])('rejects %j', (message) => {
    expect(parseMove(message, BOUNDS)).toBeNull();
  });
});

describe('parseImpact', () => {
  it('turns nonsense into zero', () => {
    for (const message of [undefined, {}, { impact: 'big' }, { impact: Infinity }, { impact: -4 }]) {
      expect(parseImpact(message)).toBe(0);
    }
  });
});

describe('MovementBudget', () => {
  it('allows riding at top speed for as long as you like', () => {
    const budget = new MovementBudget(0);
    const step = MAX_SPEED / 15;
    for (let tick = 1; tick <= 600; tick += 1) {
      expect(budget.spend((tick * 1000) / 15, tick * step, 0, (tick + 1) * step, 0)).toBe(true);
    }
  });

  it('forgives a burst of late messages', () => {
    const budget = new MovementBudget(0);
    const step = MAX_SPEED / 15;
    for (let tick = 0; tick < 45; tick += 1) {
      expect(budget.spend(3_000, tick * step, 0, (tick + 1) * step, 0)).toBe(true);
    }
  });

  it('refuses teleports, also after a long wait', () => {
    const budget = new MovementBudget(0);
    expect(budget.spend(66, 0, 0, 400, 0)).toBe(false);
    expect(budget.spend(3_600_000, 0, 0, 400, 0)).toBe(false);
  });
});
