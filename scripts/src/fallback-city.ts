import {
  LandmarkKind,
  Side,
  SIDEWALK_WIDTH,
  WorldSource,
  type Bounds,
  type Building,
  type Intersection,
  type Landmark,
  type Point,
  type Street,
} from '@deliveras/shared';
import { AddressBook } from './address-book.ts';
import type { CityPlan } from './city-plan.ts';
import { toLatin, toSignText, toStreetKey } from './greek.ts';
import {
  CASTLE_POSITION,
  CROSS_STREETS,
  GEORGIOU_SQUARE,
  LOT_DEPTH,
  LOT_FRONTAGE,
  PARALLEL_STREETS,
  PSILA_ALONIA,
  type StreetLine,
} from './patras-layout.ts';
import { createRandom, pickInt, type Random } from './random.ts';

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** Which sides of a block are visible, and which street gives them their address. */
interface BlockSides {
  north?: string;
  south?: string;
  west?: string;
  east?: string;
}

/** A side that looks onto a square: it gets a facade, but no street address. */
const FACADE_ONLY = '';

interface Lot {
  building: Building;
  door: Point;
  normal: Point;
  streetKey: string;
}

const THEATRE = { halfWidth: 14, depth: 24 } as const;
const GROUND_FLOOR_HEIGHT = 3.8;
const FLOOR_HEIGHT = 3.2;
const FACADE_COUNT = 3;
const TINT_COUNT = 10;
const SEED = 2610; // Patras area code
/** From the bounds to the edge of the quay. */
const QUAY_DEPTH = 42;
/** Land goes on this far behind and beside the city. */
const FAR = 1_600;

const halfOf = (line: StreetLine): number => line.width / 2 + SIDEWALK_WIDTH;

function lineByLabel(lines: readonly StreetLine[], label: string): StreetLine {
  const line = lines.find((candidate) => candidate.label === label);
  if (!line) throw new Error(`Street "${label}" is missing from the layout`);
  return line;
}

/** Splits a frontage into lots of roughly LOT_FRONTAGE metres with slightly uneven edges. */
function splitFrontage(from: number, to: number, random: Random): Array<readonly [number, number]> {
  const count = Math.max(1, Math.round((to - from) / LOT_FRONTAGE));
  const size = (to - from) / count;
  const edges = Array.from({ length: count + 1 }, (_, index) =>
    index === 0 || index === count ? from + index * size : from + index * size + (random() - 0.5) * 3,
  );
  return edges.slice(0, -1).map((start, index) => [start, edges[index + 1]!] as const);
}

function createBuilding(footprint: Point[], fronts: number[], random: Random): Building {
  const facade = pickInt(random, 0, FACADE_COUNT - 1);
  // Facade 0 is neoclassical: old, low houses. The rest are the usual polykatoikies.
  const floors = facade === 0 ? pickInt(random, 2, 3) : pickInt(random, 3, 6);
  return {
    footprint,
    height: GROUND_FLOOR_HEIGHT + (floors - 1) * FLOOR_HEIGHT,
    tint: pickInt(random, 0, TINT_COUNT - 1),
    facade,
    sides: footprint.map((_, index) => (fronts.includes(index) ? Side.Front : Side.Party)).join(''),
  };
}

/** Lines the street-facing sides of a block with buildings. Rings run clockwise on the map. */
function buildBlock(block: Rect, sides: BlockSides, random: Random): Lot[] {
  const { x0, x1, z0, z1 } = block;
  const has = {
    north: sides.north !== undefined,
    south: sides.south !== undefined,
    west: sides.west !== undefined,
    east: sides.east !== undefined,
  };
  const depthZ = has.north && has.south ? Math.min(LOT_DEPTH, (z1 - z0) / 2) : Math.min(LOT_DEPTH, z1 - z0);
  const depthX = has.west && has.east ? Math.min(LOT_DEPTH, (x1 - x0) / 2) : Math.min(LOT_DEPTH, x1 - x0);
  const lots: Lot[] = [];
  const add = (footprint: Point[], fronts: number[], door: Point, normal: Point, streetKey: string): void => {
    lots.push({ building: createBuilding(footprint, fronts, random), door, normal, streetKey });
  };

  if (sides.north !== undefined) {
    for (const [a, b] of splitFrontage(x0, x1, random)) {
      const fronts = [0];
      if (b === x1 && has.east) fronts.push(1);
      if (a === x0 && has.west) fronts.push(3);
      add(
        [
          [a, z0],
          [b, z0],
          [b, z0 + depthZ],
          [a, z0 + depthZ],
        ],
        fronts,
        [(a + b) / 2, z0],
        [0, -1],
        sides.north,
      );
    }
  }
  if (sides.south !== undefined) {
    for (const [a, b] of splitFrontage(x0, x1, random)) {
      const fronts = [0];
      if (a === x0 && has.west) fronts.push(1);
      if (b === x1 && has.east) fronts.push(3);
      add(
        [
          [b, z1],
          [a, z1],
          [a, z1 - depthZ],
          [b, z1 - depthZ],
        ],
        fronts,
        [(a + b) / 2, z1],
        [0, 1],
        sides.south,
      );
    }
  }
  const sideFrom = has.north ? z0 + depthZ : z0;
  const sideTo = has.south ? z1 - depthZ : z1;
  if (sideTo - sideFrom < LOT_FRONTAGE / 2) return lots;
  if (sides.west !== undefined) {
    for (const [a, b] of splitFrontage(sideFrom, sideTo, random)) {
      add(
        [
          [x0, b],
          [x0, a],
          [x0 + depthX, a],
          [x0 + depthX, b],
        ],
        [0],
        [x0, (a + b) / 2],
        [-1, 0],
        sides.west,
      );
    }
  }
  if (sides.east !== undefined) {
    for (const [a, b] of splitFrontage(sideFrom, sideTo, random)) {
      add(
        [
          [x1, a],
          [x1, b],
          [x1 - depthX, b],
          [x1 - depthX, a],
        ],
        [0],
        [x1, (a + b) / 2],
        [1, 0],
        sides.east,
      );
    }
  }
  return lots;
}

const outline = ({ x0, x1, z0, z1 }: Rect): Point[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

function toStreet(line: StreetLine, paths: Point[][]): Street {
  return {
    key: toStreetKey(line.label),
    label: line.label,
    sign: toSignText(line.label),
    latin: toLatin(line.label),
    surface: line.surface,
    width: line.width,
    paths,
    // Wide streets run both ways, the rest alternate like the real grid.
    oneWay: line.width < 10,
  };
}

/**
 * Numbers every lot the Greek way: odd on one side, even on the other, growing from the
 * street's start. Numbers never go below the distance, so both sides stay in step.
 */
function numberLots(lots: readonly Lot[], streets: readonly Street[]): AddressBook {
  const book = new AddressBook();
  const byStreet = Map.groupBy(lots, (lot) => lot.streetKey);
  for (const street of streets) {
    const start = street.paths[0]![0]!;
    const distanceTo = (lot: Lot): number => Math.hypot(lot.door[0] - start[0], lot.door[1] - start[1]);
    const ordered = (byStreet.get(street.key) ?? []).toSorted((a, b) => distanceTo(a) - distanceTo(b));
    const next = { odd: 1, even: 2 };
    for (const lot of ordered) {
      // Odd numbers on the castle side of parallel streets and the west side of cross streets.
      const side = lot.normal[1] < 0 || lot.normal[0] > 0 ? 'odd' : 'even';
      const byDistance = 2 * Math.floor(distanceTo(lot) / LOT_FRONTAGE) + (side === 'odd' ? 1 : 2);
      const number = Math.max(next[side], byDistance);
      next[side] = number + 2;
      book.add({ streetKey: street.key, number, door: lot.door, normal: lot.normal });
    }
  }
  return book;
}

function crossings(streets: readonly Street[]): Intersection[] {
  const isCross = (street: Street): boolean => street.paths[0]![0]![0] === street.paths[0]!.at(-1)![0];
  const result: Intersection[] = [];
  const covers = (path: Point[], axis: 0 | 1, value: number): readonly [boolean, boolean] => {
    const from = Math.min(path[0]![axis], path.at(-1)![axis]);
    const to = Math.max(path[0]![axis], path.at(-1)![axis]);
    return [from < value && value <= to, from <= value && value < to];
  };
  for (const [parallelIndex, parallel] of streets.entries()) {
    if (isCross(parallel)) continue;
    const z = parallel.paths[0]![0]![1];
    for (const [crossIndex, cross] of streets.entries()) {
      if (!isCross(cross)) continue;
      const x = cross.paths[0]![0]![0];
      const west = parallel.paths.some((path) => covers(path, 0, x)[0]);
      const east = parallel.paths.some((path) => covers(path, 0, x)[1]);
      const north = cross.paths.some((path) => covers(path, 1, z)[0]);
      const south = cross.paths.some((path) => covers(path, 1, z)[1]);
      if (!(west || east) || !(north || south)) continue;
      const arms: Intersection['arms'] = [];
      if (west) arms.push({ street: parallelIndex, dir: [-1, 0] });
      if (east) arms.push({ street: parallelIndex, dir: [1, 0] });
      if (north) arms.push({ street: crossIndex, dir: [0, -1] });
      if (south) arms.push({ street: crossIndex, dir: [0, 1] });
      result.push({ at: [x, z], arms });
    }
  }
  return result;
}

/** Builds the stand-in city used until a real OpenStreetMap export is supplied. */
export function buildFallbackCity(): CityPlan {
  const random = createRandom(SEED);
  const west = CROSS_STREETS[0]!;
  const east = CROSS_STREETS.at(-1)!;
  const sea = PARALLEL_STREETS[0]!;
  const top = PARALLEL_STREETS.at(-1)!;
  const squareStreet = lineByLabel(CROSS_STREETS, GEORGIOU_SQUARE.street);
  const squareNorth = lineByLabel(PARALLEL_STREETS, GEORGIOU_SQUARE.from);
  const squareSouth = lineByLabel(PARALLEL_STREETS, GEORGIOU_SQUARE.to);
  const psilaWest = lineByLabel(CROSS_STREETS, PSILA_ALONIA.west);
  const psilaEast = lineByLabel(CROSS_STREETS, PSILA_ALONIA.east);
  const psilaSouth: StreetLine = PSILA_ALONIA.southStreet;

  // --- Streets. Numbering starts at the first point: east for parallels, the sea for cross streets.
  const parallels = PARALLEL_STREETS.map((line) =>
    toStreet(line, [
      [
        [east.position, line.position],
        [west.position, line.position],
      ],
    ]),
  );
  const crosses = CROSS_STREETS.map((line) => {
    const { position: x } = line;
    const reachesPsilaAlonia = line === psilaWest || line === psilaEast;
    const end = reachesPsilaAlonia ? psilaSouth.position : top.position;
    const paths: Point[][] =
      line === squareStreet
        ? [
            [
              [x, sea.position],
              [x, squareNorth.position],
            ],
            [
              [x, squareSouth.position],
              [x, end],
            ],
          ]
        : [
            [
              [x, sea.position],
              [x, end],
            ],
          ];
    return toStreet(line, paths);
  });
  const psilaStreet = toStreet(psilaSouth, [
    [
      [psilaEast.position, psilaSouth.position],
      [psilaWest.position, psilaSouth.position],
    ],
  ]);
  const streets = [...parallels, ...crosses, psilaStreet];
  const keyOf = (line: StreetLine): string => toStreetKey(line.label);

  // --- Blocks between the streets.
  const lots: Lot[] = [];
  const solids: Point[][] = [];
  const place = (block: Rect, sides: BlockSides): void => {
    lots.push(...buildBlock(block, sides, random));
    solids.push(outline(block));
  };
  const landmarks: Landmark[] = [];
  const squareRect: Rect = {
    x0: squareStreet.position - GEORGIOU_SQUARE.halfWidth,
    x1: squareStreet.position + GEORGIOU_SQUARE.halfWidth,
    z0: squareNorth.position + halfOf(squareNorth),
    z1: squareSouth.position - halfOf(squareSouth),
  };

  for (let column = 0; column < CROSS_STREETS.length - 1; column += 1) {
    const left = CROSS_STREETS[column]!;
    const right = CROSS_STREETS[column + 1]!;
    for (let row = 0; row < PARALLEL_STREETS.length - 1; row += 1) {
      const upper = PARALLEL_STREETS[row]!;
      const lower = PARALLEL_STREETS[row + 1]!;
      const block: Rect = {
        x0: left.position + halfOf(left),
        x1: right.position - halfOf(right),
        z0: upper.position + halfOf(upper),
        z1: lower.position - halfOf(lower),
      };
      const sides: BlockSides = {
        north: keyOf(upper),
        south: keyOf(lower),
        west: keyOf(left),
        east: keyOf(right),
      };
      if (upper === squareNorth && right === squareStreet) {
        place({ ...block, x1: squareRect.x0 }, { ...sides, east: FACADE_ONLY });
      } else if (upper === squareNorth && left === squareStreet) {
        // The theatre takes the west face of this block, looking at the square.
        const theatreBack = squareRect.x1 + THEATRE.depth;
        place({ ...block, x0: theatreBack }, { ...sides, west: undefined });
        solids.push(outline({ x0: squareRect.x1, x1: theatreBack, z0: -THEATRE.halfWidth, z1: THEATRE.halfWidth }));
        for (const wing of [
          { z0: block.z0, z1: -THEATRE.halfWidth, side: { north: sides.north, west: FACADE_ONLY } },
          { z0: THEATRE.halfWidth, z1: block.z1, side: { south: sides.south, west: FACADE_ONLY } },
        ]) {
          place({ x0: squareRect.x1, x1: theatreBack, z0: wing.z0, z1: wing.z1 }, wing.side);
        }
        landmarks.push({
          kind: LandmarkKind.Theatre,
          at: [squareRect.x1 + THEATRE.depth / 2, 0],
          rotY: -Math.PI / 2,
          size: [THEATRE.halfWidth * 2, THEATRE.depth],
        });
      } else {
        place(block, sides);
      }
    }
  }

  // --- Single rows that close the city at its edges, so no street ends in a void.
  const westFace = west.position - halfOf(west);
  const eastFace = east.position + halfOf(east);
  const topFace = top.position + halfOf(top);
  const psilaSouthFace = psilaSouth.position + halfOf(psilaSouth);
  const psilaEastFace = psilaEast.position + halfOf(psilaEast);
  const seaFace = sea.position - halfOf(sea);
  place({ x0: westFace - LOT_DEPTH, x1: westFace, z0: seaFace, z1: psilaSouthFace }, { east: keyOf(west) });
  place({ x0: eastFace, x1: eastFace + LOT_DEPTH, z0: seaFace, z1: topFace }, { west: keyOf(east) });
  place(
    { x0: psilaEastFace + LOT_DEPTH, x1: eastFace + LOT_DEPTH, z0: topFace, z1: topFace + LOT_DEPTH },
    { north: keyOf(top) },
  );
  place(
    { x0: psilaEastFace, x1: psilaEastFace + LOT_DEPTH, z0: topFace, z1: psilaSouthFace },
    { west: keyOf(psilaEast) },
  );
  place(
    { x0: westFace - LOT_DEPTH, x1: psilaEastFace + LOT_DEPTH, z0: psilaSouthFace, z1: psilaSouthFace + LOT_DEPTH },
    { north: keyOf(psilaSouth) },
  );

  // --- Squares and landmarks.
  const psilaRect: Rect = {
    x0: psilaWest.position + halfOf(psilaWest),
    x1: psilaEast.position - halfOf(psilaEast),
    z0: topFace,
    z1: psilaSouth.position - halfOf(psilaSouth),
  };
  landmarks.push(
    { kind: LandmarkKind.Fountain, at: [squareStreet.position - 17, 0], rotY: 0 },
    { kind: LandmarkKind.Fountain, at: [squareStreet.position + 17, 0], rotY: 0 },
    {
      kind: LandmarkKind.Fountain,
      at: [(psilaRect.x0 + psilaRect.x1) / 2, (psilaRect.z0 + psilaRect.z1) / 2],
      rotY: 0,
    },
    { kind: LandmarkKind.Castle, at: CASTLE_POSITION, rotY: 0 },
    { kind: LandmarkKind.Ferry, at: [60, seaFace - QUAY_DEPTH - 120], rotY: 0 },
    { kind: LandmarkKind.Lighthouse, at: [-330, seaFace - QUAY_DEPTH - 12], rotY: 0 },
  );

  const bounds: Bounds = { minX: westFace, maxX: eastFace, minZ: seaFace - 5, maxZ: psilaSouthFace };
  return {
    source: WorldSource.Fallback,
    bounds,
    streets,
    byways: [],
    trails: [],
    rails: [],
    yards: [],
    carParks: [],
    greens: [],
    land: [outline({ x0: -FAR, x1: FAR, z0: bounds.minZ - QUAY_DEPTH, z1: bounds.maxZ + FAR })],
    outskirts: { buildings: [], roads: [] },
    intersections: crossings(streets),
    buildings: lots.map((lot) => lot.building),
    solids,
    addresses: numberLots(lots, streets),
    squares: [
      { label: GEORGIOU_SQUARE.label, outline: outline(squareRect), isPark: false },
      { label: PSILA_ALONIA.label, outline: outline(psilaRect), isPark: false },
    ],
    landmarks,
    trees: [],
    lights: crossings(streets).map(({ at }) => at),
    spawns: [-24, 0, 24].flatMap((offset) => [
      { at: [squareStreet.position + offset, squareRect.z1 - 6] as const, rotY: 0 },
      { at: [squareStreet.position + offset, squareRect.z0 + 6] as const, rotY: Math.PI },
    ]),
  };
}
