import { readFileSync } from 'node:fs';
import { StreetSurface, USUAL_SWING, type Point, type WorldData } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { DrivenArea, swingFor } from './driven-area.ts';
import { RingIndex, RoadIndex } from './planar.ts';

const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];
/** East, then right towards the south, round a corner at about (0, 0). */
const from: Point[] = [
  [-40, -2.5],
  [-6, -2.5],
];
const to: Point[] = [
  [2.5, 6],
  [2.5, 40],
];
/** The two streets that meet there, 8 m wide. */
const roads = new RoadIndex([
  {
    width: 8,
    paths: [
      [
        [-50, -4],
        [50, -4],
      ],
      [
        [4, -50],
        [4, 50],
      ],
    ],
  },
]);
/** Everything is road. */
const field = new RoadIndex([
  {
    width: 400,
    paths: [
      [
        [-50, 0],
        [50, 0],
      ],
    ],
  },
]);

describe('swingFor', () => {
  it('takes the usual curve where nothing is in the way', () => {
    expect(swingFor(from, to, new RingIndex([]), field)).toBe(USUAL_SWING);
  });

  it('swings out round a wall, or round the pavement', () => {
    const house = new RingIndex([box(-30, 0, 0, 30)]);
    expect(swingFor(from, to, house, field)).toBeGreaterThan(USUAL_SWING);
    expect(swingFor(from, to, new RingIndex([]), roads)).toBeGreaterThan(USUAL_SWING);
  });

  it('gives up where a wall stands across the way', () => {
    expect(swingFor(from, to, new RingIndex([box(-3, -10, 3, 0)]), field)).toBeUndefined();
  });
});

describe('DrivenArea', () => {
  const area = new DrivenArea([
    { points: from, next: [1] },
    { points: to, next: [] },
  ]);

  it('covers the lanes and the turn between them, as wide as a car', () => {
    for (const at of [
      [-20, -2.5],
      [-20, -1.6],
      [0.5, 0],
      [2.5, 20],
    ] as const)
      expect(area.covers(at), at.join()).toBe(true);
  });

  it('leaves the corners and the kerbs free', () => {
    for (const at of [
      [-20, 0],
      [-4, 4],
      [6, -6],
      [4.4, 20],
    ] as const)
      expect(area.covers(at), at.join()).toBe(false);
  });
});

describe('the real city', () => {
  const world = JSON.parse(
    readFileSync(new URL('../../shared/data/patras-world.json', import.meta.url), 'utf8'),
  ) as WorldData;

  it('has nothing standing where cars drive', () => {
    const area = new DrivenArea(world.lanes);
    const standing = [world.trees, world.lamps, world.signals, world.streetSigns, world.trafficSigns].flat();
    expect(standing.filter(({ at }) => area.covers(at)).map(({ at }) => at)).toEqual([]);
  });

  it('lets riders start in a street, out of the way of cars', () => {
    const area = new DrivenArea(world.lanes);
    const asphalt = new RoadIndex(world.streets.filter(({ surface }) => surface === StreetSurface.Asphalt));
    expect(world.spawns.length).toBeGreaterThan(3);
    for (const { at } of world.spawns) {
      expect(asphalt.covers(at, 0), at.join()).toBe(true);
      // Half a scooter, and the scatter of the server.
      const around = [0, 1, 2, 3].map((quarter): Point => [
        at[0] + Math.sin((quarter * Math.PI) / 2),
        at[1] + Math.cos((quarter * Math.PI) / 2),
      ]);
      expect(
        around.some((spot) => area.covers(spot)),
        at.join(),
      ).toBe(false);
    }
  });

  it('has no turn that leads through a wall', () => {
    const walls = new RingIndex(world.solids);
    const blocked = world.lanes.flatMap(({ points, next }) =>
      next.filter((to) => swingFor(points, world.lanes[to]!.points, walls, field) === undefined),
    );
    expect(blocked).toEqual([]);
  });
});
