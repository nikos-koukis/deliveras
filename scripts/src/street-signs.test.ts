import {
  SIGN_BLADE,
  StreetSurface,
  type Intersection,
  type Point,
  type Street,
  type StreetSign,
} from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { distanceToRing, isInsideRing, type Ring } from './planar.ts';
import { placeStreetSigns } from './street-signs.ts';

const BALCONY = 1.15;
const BALCONIES_START = 3.7;

const street = (
  sign: string,
  width: number,
  path: Point[],
  surface: StreetSurface = StreetSurface.Asphalt,
): Street => ({
  key: sign,
  sign,
  label: sign,
  latin: sign,
  width,
  surface,
  oneWay: false,
  paths: [path],
});
const cross = (width: number): { streets: Street[]; intersections: Intersection[] } => ({
  streets: [
    street('A', width, [
      [-80, 0],
      [80, 0],
    ]),
    street('B', width, [
      [0, -80],
      [0, 80],
    ]),
  ],
  intersections: [
    {
      at: [0, 0],
      arms: [
        { street: 0, dir: [1, 0] },
        { street: 0, dir: [-1, 0] },
        { street: 1, dir: [0, 1] },
        { street: 1, dir: [0, -1] },
      ],
    },
  ],
});
/** Four blocks of houses, with this much space from wall to wall in both streets. */
const blocks = (gap: number): Ring[] =>
  [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ].map(([x, z]) => {
    const [near, far] = [gap / 2, 60];
    return [
      [x! * near, z! * near],
      [x! * far, z! * near],
      [x! * far, z! * far],
      [x! * near, z! * far],
    ] as const satisfies Ring;
  });

/** The smallest distance from any point of a plate to any wall; 0 inside a building. */
const plateGap = ({ blades, scale }: StreetSign, walls: readonly Ring[]): number => {
  const half = (SIGN_BLADE.width * scale) / 2;
  let gap = Infinity;
  for (const { at, rotY } of blades) {
    for (let along = -half; along <= half; along += half / 25) {
      const spot: Point = [at[0] + Math.cos(rotY) * along, at[1] - Math.sin(rotY) * along];
      for (const wall of walls) gap = Math.min(gap, isInsideRing(spot, wall) ? 0 : distanceToRing(spot, wall));
    }
  }
  return gap;
};

const namesOn = (signs: readonly StreetSign[], streets: readonly Street[]): string[] =>
  signs.flatMap(({ blades }) => blades.map((blade) => streets[blade.street]!.sign)).toSorted();

/** Whether a rider in the middle of a street sees the whole plate with this name, and not from its edge. */
const canRead = (eye: Point, name: string, signs: StreetSign[], streets: Street[], walls: readonly Ring[]): boolean =>
  signs.some(({ blades, scale }) =>
    blades.some(({ street: index, at, rotY }) => {
      if (streets[index]!.sign !== name) return false;
      const [dx, dz] = [at[0] - eye[0], at[1] - eye[1]];
      if (Math.abs(dx * Math.sin(rotY) + dz * Math.cos(rotY)) < 0.5 * Math.hypot(dx, dz)) return false;
      return [-1, 0, 1].every((end) => {
        const along = (end * SIGN_BLADE.width * scale) / 2;
        const spot: Point = [at[0] + Math.cos(rotY) * along, at[1] - Math.sin(rotY) * along];
        return Array.from({ length: 101 }, (_, step) => step / 100).every(
          (share) =>
            !walls.some((wall) =>
              isInsideRing([eye[0] + (spot[0] - eye[0]) * share, eye[1] + (spot[1] - eye[1]) * share], wall),
            ),
        );
      });
    }),
  );

describe('placeStreetSigns', () => {
  it('names every street once, all on one post', () => {
    const { streets, intersections } = cross(8);
    const signs = placeStreetSigns(streets, [], intersections, []);
    expect(signs).toHaveLength(1);
    expect(signs[0]!.scale).toBe(1);
    expect(namesOn(signs, streets)).toEqual(['A', 'B']);
  });

  it.each([
    [10, 16],
    [6, 8.6],
    [5, 7],
    [3.4, 5.5],
  ])('keeps plates of a %d m street out of walls and balconies %d m apart', (width, gap) => {
    const { streets, intersections } = cross(width);
    const walls = blocks(gap);
    const signs = placeStreetSigns(streets, [], intersections, walls);
    expect(namesOn(signs, streets)).toEqual(['A', 'B']);
    for (const sign of signs) {
      expect(plateGap(sign, walls)).toBeGreaterThan(sign.top > BALCONIES_START ? BALCONY : 0.15);
      for (const wall of walls) expect(isInsideRing(sign.at, wall)).toBe(false);
    }
  });

  it.each([
    [10, 16],
    [6, 8.6],
    [5, 7],
  ])('shows the cross street to riders from every side of a %d m street, past walls %d m apart', (width, gap) => {
    const { streets, intersections } = cross(width);
    const walls = blocks(gap);
    const signs = placeStreetSigns(streets, [], intersections, walls);
    for (const { street: own, dir } of intersections[0]!.arms) {
      // Close by, a plate on the near corner of a wide street is already beside the rider.
      const isReadable = [9, 15, 22].some((distance) =>
        canRead([dir[0] * distance, dir[1] * distance], own === 0 ? 'B' : 'A', signs, streets, walls),
      );
      expect(isReadable).toBe(true);
    }
  });

  it('puts the third name of a crossing on another post', () => {
    const { streets, intersections } = cross(8);
    const third = street('C', 6, [
      [0, 0],
      [60, 60],
    ]);
    const crossing = {
      ...intersections[0]!,
      arms: [...intersections[0]!.arms, { street: 2, dir: [Math.SQRT1_2, Math.SQRT1_2] as const }],
    };
    const signs = placeStreetSigns([...streets, third], [], [crossing], []);
    expect(signs).toHaveLength(2);
    expect(namesOn(signs, [...streets, third])).toEqual(['A', 'B', 'C']);
  });

  it('takes the carriageways of an avenue for one junction, and the next street for another', () => {
    const across = (x: number, name: number): Intersection => ({
      at: [x, 0],
      arms: [
        { street: 0, dir: [1, 0] },
        { street: 0, dir: [-1, 0] },
        { street: name, dir: [0, 1] },
        { street: name, dir: [0, -1] },
      ],
    });
    const lane = (name: string, x: number): Street =>
      street(name, 5, [
        [x, -80],
        [x, 80],
      ]);
    const streets = [cross(6).streets[0]!, lane('B', 0), lane('B', 12), lane('C', 40)];
    const signs = placeStreetSigns(streets, [], [across(0, 1), across(12, 2), across(40, 3)], []);
    expect(namesOn(signs, streets)).toEqual(['A', 'A', 'B', 'C']);
  });
});
