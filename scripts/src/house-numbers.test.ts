import { Side, StreetSurface, type Building, type Point, type Street, type StreetSign } from '@deliveras/shared';
import { describe, expect, it } from 'vitest';
import { AddressBook, type Address } from './address-book.ts';
import { addNumberRanges, numberHouses } from './house-numbers.ts';

const street = (key: string, path: Point[]): Street => ({
  key,
  sign: key,
  label: key,
  latin: key,
  width: 8,
  surface: StreetSurface.Asphalt,
  oneWay: false,
  paths: [path],
});
/** Runs along x, 480 metres long. Its walls stand on z = -7 and z = 7. */
const main = street('main', [
  [0, 0],
  [480, 0],
]);
const lines = new Map([['main', main.paths[0]!]]);

/** A house with one wall on the pavement of the main street. */
function house(from: number, to: number, side: 1 | -1, setback = 0): Building {
  const [near, far] = [side * (7 + setback), side * (25 + setback)];
  // Clockwise on the map, like every footprint.
  const footprint: Point[] = [
    [from, Math.min(near, far)],
    [to, Math.min(near, far)],
    [to, Math.max(near, far)],
    [from, Math.max(near, far)],
  ];
  const sides = footprint.map((_, index) => (index === (side === 1 ? 0 : 2) ? Side.Front : Side.Party)).join('');
  return { footprint, height: 12, tint: 0, facade: 0, sides };
}
const terrace = (side: 1 | -1, width = 16): Building[] =>
  Array.from({ length: 480 / width }, (_, index) => house(index * width, (index + 1) * width, side));

const known = (number: number, metres: number): Address => {
  const side = number % 2 === 1 ? 1 : -1;
  return { streetKey: 'main', number, door: [metres, side * 7], normal: [0, -side] };
};
function numbered(buildings: readonly Building[], addresses: readonly Address[] = []): Address[] {
  const book = new AddressBook();
  for (const address of addresses) book.add(address);
  numberHouses(book, [main], lines, buildings);
  return book.all().toSorted((a, b) => a.door[0] - b.door[0]);
}

describe('house numbers', () => {
  const both = [...terrace(1), ...terrace(-1)];

  it('rise along the street, odd on one side and even on the other', () => {
    const houses = numbered(both);
    expect(houses.length).toBeGreaterThan(50);
    for (const [side, rest] of [
      [1, 1],
      [-1, 0],
    ] as const) {
      const numbers = houses.filter(({ door }) => Math.sign(door[1]) === side).map(({ number }) => number);
      expect(numbers.every((number) => number > 0 && number % 2 === rest)).toBe(true);
      expect(numbers).toEqual([...new Set(numbers)].toSorted((a, b) => a - b));
    }
  });

  it('stay in step across the street', () => {
    const houses = numbered(both);
    for (const { door, number } of houses.filter(({ door }) => door[1] > 0)) {
      const opposite = houses.find((other) => other.door[1] < 0 && Math.abs(other.door[0] - door[0]) < 1);
      if (opposite) expect(Math.abs(opposite.number - number)).toBeLessThanOrEqual(3);
    }
  });

  it('lead up to the addresses of the game and go on from there', () => {
    const addresses = [known(21, 100), known(91, 300), known(40, 160)];
    const houses = numbered(both, addresses);
    for (const address of addresses) expect(houses).toContainEqual(address);
    for (const [at, low, high] of [
      [50, 1, 21],
      [130, 21, 40],
      [220, 40, 91],
      [400, 91, 125],
    ] as const) {
      const near = houses.filter(({ door }) => Math.abs(door[0] - at) < 20);
      expect(near.length).toBeGreaterThan(1);
      for (const { number } of near) expect(number >= low && number <= high, `${number} at ${at}`).toBe(true);
    }
  });

  it('leave the shop signs beside an address of the game alone', () => {
    const houses = numbered(both, [known(33, 203)]);
    const beside = houses.filter(({ door, number }) => number !== 33 && Math.hypot(door[0] - 203, door[1] - 7) < 9);
    expect(beside).toEqual([]);
  });

  it('are never made up where two addresses leave no number between them', () => {
    const between = numbered(both, [known(51, 200), known(53, 260)]).filter(
      ({ door }) => door[1] > 0 && door[0] > 200 && door[0] < 260,
    );
    expect(between).toEqual([]);
  });

  it('hang on the wall between two shop windows, and long walls get more of them', () => {
    const plates = numbered([house(100, 160, 1)]);
    expect(plates).toHaveLength(3);
    for (const { door, normal } of plates) {
      expect(door[1]).toBeCloseTo(7);
      expect(normal).toEqual([0, -1]);
      expect(door[0] % 4).toBeCloseTo(0);
    }
  });

  it('are only for walls that look at the street from its pavement', () => {
    const [behind, far, party] = [house(100, 116, 1, 12), house(200, 216, 1, 30), house(300, 316, 1)];
    expect(numbered([house(96, 120, 1), behind!, far!, { ...party!, sides: 'pppp' }])).toHaveLength(1);
  });
});

describe('street signs with numbers', () => {
  const cross = [100, 200, 300].map((x, index) =>
    street(`cross-${index}`, [
      [x, -50],
      [x, 50],
    ]),
  );
  const streets = [main, ...cross];
  const intersections = [100, 200, 300].map((x, index) => ({
    at: [x, 0] as const,
    arms: [
      { street: 0, dir: [1, 0] as const },
      { street: index + 1, dir: [0, 1] as const },
    ],
  }));
  const sign = (x: number, rotY: number): StreetSign => ({
    at: [x + 6, 6],
    top: 4.7,
    scale: 1,
    blades: [{ street: 0, at: [x + 6, 6], rotY }],
  });
  const addresses = [known(11, 60), known(14, 90), known(21, 130), known(28, 170), known(45, 280)];
  const bladeAt = (x: number, rotY: number): StreetSign['blades'][number] =>
    addNumberRanges([sign(x, rotY)], streets, intersections, addresses)[0]!.blades[0]!;

  // The run of a street that follows the shore starts in the east, so "up" is where its line says it is.
  it('say which numbers come next to the left and to the right', () => {
    expect(bladeAt(100, 0)).toMatchObject({ left: [11, 14], right: [21, 28] });
  });

  it('point the other way on a plate that faces the other way', () => {
    expect(bladeAt(100, Math.PI)).toMatchObject({ left: [21, 28], right: [11, 14] });
  });

  it('say nothing on a side without houses', () => {
    const blade = bladeAt(300, 0);
    expect(blade.left).toEqual([45, 45]);
    expect(blade).not.toHaveProperty('right');
  });
});
