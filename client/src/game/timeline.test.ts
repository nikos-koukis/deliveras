import { describe, expect, it } from 'vitest';
import { remember, spanAt, type Timed } from './timeline.ts';

const entries: Timed[] = [{ clock: 0 }, { clock: 100 }, { clock: 300 }];

describe('timeline', () => {
  it('finds the entries around a moment', () => {
    expect(spanAt(entries, 50)).toEqual({ from: entries[0], to: entries[1], share: 0.5 });
    expect(spanAt(entries, 150)).toEqual({ from: entries[1], to: entries[2], share: 0.25 });
  });

  it('stays within the known entries unless it may guess', () => {
    expect(spanAt(entries, -500)?.share).toBe(0);
    expect(spanAt(entries, 900)?.share).toBe(1);
    expect(spanAt(entries, 900, 1.5)?.share).toBe(1.5);
  });

  it('needs two entries, and forgets old ones', () => {
    expect(spanAt(entries.slice(0, 1), 50)).toBeNull();
    expect(remember([...entries, { clock: 400 }], { clock: 500 })).toHaveLength(4);
  });
});
