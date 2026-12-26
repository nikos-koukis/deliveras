import { beforeEach, describe, expect, it } from 'vitest';
import { driveInput, holdWith, releaseAll } from './controls.ts';

const held = (): string[] =>
  Object.entries(driveInput)
    .filter(([, isHeld]) => isHeld)
    .map(([control]) => control);

const [LEFT_THUMB, RIGHT_THUMB, THIRD] = [1, 2, 3];

describe('fingers on the driving buttons', () => {
  beforeEach(releaseAll);

  it('steer and ride at the same time', () => {
    holdWith(LEFT_THUMB, 'left');
    holdWith(RIGHT_THUMB, 'forward');
    expect(held()).toEqual(['forward', 'left']);
    holdWith(LEFT_THUMB, null);
    expect(held()).toEqual(['forward']);
  });

  it('let go of one arrow when they slide to the other', () => {
    holdWith(LEFT_THUMB, 'left');
    holdWith(LEFT_THUMB, 'right');
    expect(held()).toEqual(['right']);
  });

  it('keep a button down until the last of them leaves it', () => {
    holdWith(RIGHT_THUMB, 'forward');
    holdWith(THIRD, 'forward');
    holdWith(RIGHT_THUMB, null);
    expect(held()).toEqual(['forward']);
    holdWith(THIRD, null);
    expect(held()).toEqual([]);
  });

  it('are forgotten when everything is released, and count again once they move', () => {
    holdWith(RIGHT_THUMB, 'forward');
    releaseAll();
    expect(held()).toEqual([]);
    holdWith(RIGHT_THUMB, 'forward');
    expect(held()).toEqual(['forward']);
    holdWith(RIGHT_THUMB, null);
    expect(held()).toEqual([]);
  });

  it('may leave without ever having held anything', () => {
    holdWith(THIRD, null);
    expect(held()).toEqual([]);
  });
});
