import { StreetSurface, type Point } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { boxAround, clipPath, RingIndex, RoadIndex, roundCorners } from './planar.ts';
import { fitWidth } from './street-width.ts';

const box = (x0: number, z0: number, x1: number, z1: number): Point[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

describe('roundCorners', () => {
  const corner: Point[] = [
    [0, 0],
    [20, 0],
    [20, 20],
  ];
  /** The sharpest bend between two pieces of a line, in degrees. */
  const sharpest = (line: readonly Point[]): number => {
    const headings = line.slice(1).map(([x, z], index) => Math.atan2(z - line[index]![1], x - line[index]![0]));
    return Math.max(...headings.slice(1).map((to, index) => Math.abs(to - headings[index]!) * (180 / Math.PI)));
  };

  it('spreads a sharp corner over a curve and keeps both ends', () => {
    const rounded = roundCorners(corner, 5);
    expect(sharpest(corner)).toBeCloseTo(90);
    expect(sharpest(rounded)).toBeLessThan(25);
    expect([rounded[0], rounded.at(-1)]).toEqual([corner[0], corner[2]]);
    expect(rounded[1]![0]).toBeCloseTo(15);
  });

  it('never repeats a point where two corners are close together', () => {
    const rounded = roundCorners(
      [
        [-20, 0],
        [0, 0],
        [0, 3],
        [20, 3],
      ],
      5,
    );
    const steps = rounded.slice(1).map(([x, z], index) => Math.hypot(x - rounded[index]![0], z - rounded[index]![1]));
    expect(Math.min(...steps)).toBeGreaterThan(0.05);
  });

  it('leaves gentle bends alone', () => {
    const gentle: Point[] = [
      [0, 0],
      [20, 0],
      [40, 3],
    ];
    expect(roundCorners(gentle, 5)).toEqual(gentle);
  });
});

describe('clipPath', () => {
  const rect = { minX: 0, maxX: 10, minZ: 0, maxZ: 10 };

  it('cuts a line that leaves and comes back into two pieces', () => {
    const pieces = clipPath(
      [
        [5, 5],
        [15, 5],
        [15, 8],
        [5, 8],
      ],
      rect,
    );
    expect(pieces).toEqual([
      [
        [5, 5],
        [10, 5],
      ],
      [
        [10, 8],
        [5, 8],
      ],
    ]);
  });

  it('keeps the exact points inside and drops lines that never enter', () => {
    const inside: Point[] = [
      [1.23, 4.56],
      [7.89, 1.01],
    ];
    expect(clipPath(inside, rect)).toEqual([inside]);
    expect(
      clipPath(
        [
          [-5, 20],
          [20, 20],
        ],
        rect,
      ),
    ).toEqual([]);
  });
});

describe('boxAround', () => {
  it('lines up with the walls, not with the tightest diagonal', () => {
    // A cross-shaped church, turned by 30°.
    const [cos, sin] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
    const cross: Point[] = [
      [-20, -5],
      [-6, -5],
      [-6, -12],
      [6, -12],
      [6, -5],
      [20, -5],
      [20, 5],
      [6, 5],
      [6, 12],
      [-6, 12],
      [-6, 5],
      [-20, 5],
    ].map(([x, z]): Point => [100 + x! * cos - z! * sin, 50 + x! * sin + z! * cos]);
    const { centre, along, length, width } = boxAround(cross);
    expect(length).toBeCloseTo(40);
    expect(width).toBeCloseTo(24);
    expect(centre[0]).toBeCloseTo(100);
    expect(centre[1]).toBeCloseTo(50);
    expect(Math.abs(along[0] * cos + along[1] * sin)).toBeCloseTo(1);
  });
});

describe('RoadIndex', () => {
  it('covers the road up to its kerb plus the margin', () => {
    const paths = [
      [
        [0, 0],
        [100, 0],
      ],
    ] as const satisfies Point[][];
    const roads = new RoadIndex([{ paths, width: 8 }]);
    expect(roads.covers([50, 3.9], 0)).toBe(true);
    expect(roads.covers([50, 4.5], 0)).toBe(false);
    expect(roads.covers([50, 4.5], 1)).toBe(true);
    expect(roads.covers([400, 400], 1)).toBe(false);
  });
});

describe('fitWidth', () => {
  const road = (width: number, surface: StreetSurface = StreetSurface.Asphalt): Parameters<typeof fitWidth>[0] => ({
    surface,
    width,
    paths: [
      [
        [0, 0],
        [80, 0],
      ],
    ],
  });
  /** Houses on both sides, this far from each other. */
  const canyon = (gap: number): RingIndex => new RingIndex([box(0, gap / 2, 80, 30), box(0, -30, 80, -gap / 2)]);

  it('leaves room for people on both sides of a narrow street', () => {
    const fitted = fitWidth(road(10), canyon(9));
    expect(fitted).toBeGreaterThan(5.9);
    expect(fitted).toBeLessThan(7);
  });

  it('never widens a street, and never makes it too narrow to drive', () => {
    expect(fitWidth(road(6), canyon(20))).toBe(6);
    expect(fitWidth(road(8), canyon(5))).toBe(5);
    expect(fitWidth(road(8, StreetSurface.Pedestrian), canyon(4))).toBe(3.4);
  });

  it('believes the map where there are no houses on both sides', () => {
    expect(fitWidth(road(10), new RingIndex([box(0, 4, 80, 30)]))).toBe(10);
  });
});
