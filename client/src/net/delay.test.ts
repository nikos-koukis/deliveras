import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDelayMeter } from './delay.ts';

describe('measuring the delay', () => {
  let answers: ((ms: number) => void)[];
  let askDelay: () => number | null;

  beforeEach(() => {
    vi.useFakeTimers();
    answers = [];
    askDelay = createDelayMeter({ ping: (onAnswer) => void answers.push(onAnswer) });
  });
  afterEach(() => vi.useRealTimers());

  it('knows nothing before the first answer', () => {
    expect(askDelay()).toBeNull();
    expect(answers).toHaveLength(1);
  });

  it('reports the last answer and asks the next question', () => {
    askDelay();
    answers[0]!(45);
    vi.advanceTimersByTime(1_000);
    expect(askDelay()).toBe(45);
    expect(answers).toHaveLength(2);
  });

  it('counts the waiting while an answer is overdue, and asks nothing else', () => {
    askDelay();
    answers[0]!(45);
    askDelay();
    vi.advanceTimersByTime(1_000);
    expect(askDelay()).toBe(1_000);
    vi.advanceTimersByTime(2_000);
    expect(askDelay()).toBe(3_000);
    expect(answers).toHaveLength(2);
    answers[1]!(3_200);
    expect(askDelay()).toBe(3_200);
  });
});
