import {
  RoadSign,
  StreetSurface,
  type Intersection,
  type Point,
  type Street,
  type StreetSign,
  type TrafficSign,
} from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { buildTrafficNetwork } from './lanes.ts';
import { distanceToRing, isInsideRing, type Ring } from './planar.ts';
import { placeTrafficSigns } from './traffic-signs.ts';

const street = (key: string, path: Point[], more: Partial<Street> = {}): Street => ({
  key,
  sign: key,
  label: key,
  latin: key,
  width: 8,
  surface: StreetSurface.Asphalt,
  oneWay: false,
  paths: [path],
  ...more,
});
/** A main street from west to east and a one-way street that crosses it from north to south, joined into rings. */
const main = street('main', [
  [-100, 0],
  [0, 0],
  [100, 0],
]);
const side = street(
  'side',
  [
    [0, -100],
    [0, 0],
    [0, 100],
  ],
  { width: 6, oneWay: true },
);
const ring = street('ring', [
  [-100, 0],
  [0, -100],
  [100, 0],
  [0, 100],
  [-100, 0],
]);
const streets = [main, side, ring];

const place = (
  options: {
    streets?: Street[];
    solids?: Ring[];
    poles?: Point[];
    streetSigns?: StreetSign[];
    carParks?: Ring[];
    intersections?: Intersection[];
    lights?: Point[];
  } = {},
): TrafficSign[] => {
  const all = options.streets ?? streets;
  const { links, approaches } = buildTrafficNetwork(all, options.lights ?? []);
  return placeTrafficSigns({
    streets: all,
    intersections: options.intersections ?? [],
    links,
    approaches,
    solids: options.solids ?? [],
    poles: options.poles ?? [],
    streetSigns: options.streetSigns ?? [],
    carParks: options.carParks ?? [],
    hasParking: ({ oneWay }) => oneWay,
    isDriven: () => false,
  });
};
const near = ([x, z]: Point, reach: number, signs: readonly TrafficSign[]): TrafficSign[] =>
  signs.filter(({ at }) => Math.hypot(at[0] - x, at[1] - z) < reach);
const kindsOf = (signs: readonly TrafficSign[]): RoadSign[] => signs.flatMap(({ kinds }) => kinds);
/** Where the plate looks. */
const front = ({ rotY }: TrafficSign): Point => [Math.sin(rotY), Math.cos(rotY)];

describe('placeTrafficSigns', () => {
  const signs = place();
  const crossing = near([0, 0], 25, signs);

  it('stops the side street, not the main one', () => {
    const stops = crossing.filter(({ kinds }) => kinds.includes(RoadSign.Stop));
    expect(stops).toHaveLength(1);
    const [stop] = stops;
    // Drivers come from the north: the sign is before the crossing, on their right, and faces them.
    expect(stop!.at[1]).toBeLessThan(-4);
    expect(stop!.at[0]).toBeLessThan(-3);
    expect(front(stop!)[1]).toBeCloseTo(-1);
  });

  it('has no STOP sign where there are traffic lights', () => {
    expect(kindsOf(near([0, 0], 25, place({ lights: [[1, 1]] })))).not.toContain(RoadSign.Stop);
  });

  it('shows the way into a one-way street and keeps drivers out of its end', () => {
    const [oneWay] = crossing.filter(({ kinds }) => kinds.includes(RoadSign.OneWay));
    expect(oneWay!.at[1]).toBeGreaterThan(4);
    expect(front(oneWay!)[1]).toBeCloseTo(-1);
    const [noEntry] = crossing.filter(({ kinds }) => kinds.includes(RoadSign.NoEntry));
    expect(noEntry!.at[1]).toBeLessThan(-4);
    expect(front(noEntry!)[1]).toBeCloseTo(1);
  });

  it('forbids only the turns against the one-way street', () => {
    // North is closed: that is on the left for drivers going east, on the right for those going west.
    const turns = crossing.filter(({ kinds }) => !kinds.includes(RoadSign.NoParking));
    const eastbound = turns.filter((sign) => front(sign)[0] < -0.9);
    const westbound = turns.filter((sign) => front(sign)[0] > 0.9);
    expect(kindsOf(eastbound)).toEqual([RoadSign.NoLeftTurn]);
    expect(kindsOf(westbound)).toEqual([RoadSign.NoRightTurn]);
  });

  it('forbids parking only on the side without parked cars', () => {
    const alongSide = signs.filter(({ at, kinds }) => kinds.includes(RoadSign.NoParking) && Math.abs(at[0]) < 5);
    expect(alongSide.length).toBeGreaterThan(0);
    // Traffic goes south and parks on its right, in the west.
    for (const { at } of alongSide) expect(at[0]).toBeGreaterThan(3);
  });

  it('keeps out of walls and away from other poles', () => {
    const walls: Ring[] = [
      [
        [-60, -60],
        [-3.8, -60],
        [-3.8, -4.4],
        [-60, -4.4],
      ],
    ];
    const poles: Point[] = signs.map(({ at }) => at);
    const moved = place({ solids: walls, poles });
    expect(moved.length).toBeGreaterThan(signs.length * 0.8);
    for (const { at } of moved) {
      expect(walls.some((wall) => isInsideRing(at, wall) || distanceToRing(at, wall) < 0.45)).toBe(false);
      expect(poles.every((pole) => Math.hypot(pole[0] - at[0], pole[1] - at[1]) >= 1)).toBe(true);
    }
  });

  it('moves to where no street name hides it', () => {
    const [noEntry] = crossing.filter(({ kinds }) => kinds.includes(RoadSign.NoEntry));
    const [x, z] = noEntry!.at;
    // A plate right in front of it, seen from the crossing.
    const plate: StreetSign = {
      at: [x, z + 2],
      top: 3.6,
      scale: 1,
      blades: [{ street: 0, at: [x, z + 2], rotY: 0 }],
    };
    const [moved] = near([0, 0], 25, place({ streetSigns: [plate] })).filter(({ kinds }) =>
      kinds.includes(RoadSign.NoEntry),
    );
    expect(moved!.at).not.toEqual(noEntry!.at);
    // The line of sight from the middle of the street, 13 m before the sign, where it passes the plate.
    const share = (z + 2 - moved!.at[1]) / 13;
    const passing = moved!.at[0] * (1 - share);
    expect(share < 0 || Math.abs(passing - x) > 1.95).toBe(true);
  });

  it('does not stand in front of a street name', () => {
    const [stop] = crossing.filter(({ kinds }) => kinds.includes(RoadSign.Stop));
    const [x, z] = stop!.at;
    // On the line from the driver, 13 m before the sign in the middle of the street, to a plate behind it.
    const middle: Point = [x + x * 0.3, z + 13 * 0.3];
    const plate: StreetSign = { at: middle, top: 4.72, scale: 1, blades: [{ street: 0, at: middle, rotY: 0 }] };
    const [moved] = near([0, 0], 25, place({ streetSigns: [plate] })).filter(({ kinds }) =>
      kinds.includes(RoadSign.Stop),
    );
    const eye: Point = [0, moved!.at[1] - 13];
    const share = 13 / (middle[1] - eye[1]);
    const passing = [-1.95, 0, 1.95].map((along) => Math.abs((middle[0] + along) * share - moved!.at[0]));
    expect(moved!.at).not.toEqual(stop!.at);
    for (const gap of passing) expect(gap).toBeGreaterThan(0.3);
  });

  it('marks pedestrian streets and car parks', () => {
    const lane = street(
      'lane',
      [
        [50, 0],
        [50, 60],
      ],
      { surface: StreetSurface.Pedestrian, width: 5 },
    );
    const intersections: Intersection[] = [
      {
        at: [50, 0],
        arms: [
          { street: 0, dir: [1, 0] },
          { street: 0, dir: [-1, 0] },
          { street: 3, dir: [0, 1] },
        ],
      },
    ];
    const carPark: Ring = [
      [-90, 6],
      [-60, 6],
      [-60, 30],
      [-90, 30],
    ];
    const more = place({ streets: [...streets, lane], intersections, carParks: [carPark] });
    const [walkers] = more.filter(({ kinds }) => kinds.includes(RoadSign.Pedestrians));
    expect(walkers!.at[1]).toBeGreaterThan(4);
    expect(front(walkers!)[1]).toBeCloseTo(-1);
    const [parking] = more.filter(({ kinds }) => kinds.includes(RoadSign.CarPark));
    expect(distanceToRing(parking!.at, carPark)).toBeLessThan(0.1);
  });
});
