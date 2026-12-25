import { LatheGeometry, Shape, Vector2, type BufferGeometry } from 'three';
import { ModelBuilder } from './model-builder.ts';

const PLASTER = ['#d8bd8e', '#e2d8c4', '#cfa78f', '#dcd9cf'] as const;
const TRIM = '#e6dfcf';
const TILES = ['#9c5238', '#a65f42', '#8c4a36'] as const;
const LEAD = '#76828a';
const GLASS = '#1b232b';
const WOOD = '#4a2f1f';
const GOLD = '#b8933f';
/** Wider churches are cathedrals: two bell towers, four small domes and lead roofs. */
const LARGE = 18;
const VAST = 45;

export interface ChurchPlan {
  width: number;
  depth: number;
  hasDome: boolean;
  /** 0 to 1: picks the colours. */
  seed: number;
}

/** A round-headed opening, as a flat outline standing on its sill. */
function arch(width: number, height: number): Shape {
  const half = width / 2;
  return new Shape()
    .moveTo(-half, 0)
    .lineTo(half, 0)
    .lineTo(half, height - half)
    .absarc(0, height - half, half, 0, Math.PI, false)
    .closePath();
}

/** Any Greek church that has a footprint on the map. Origin: middle of the footprint, entrance towards +z. */
export function createChurch({ width, depth, hasDome, seed }: ChurchPlan): BufferGeometry {
  const model = new ModelBuilder({ smooth: true });
  const wall = PLASTER[Math.floor(seed * PLASTER.length)]!;
  const isLarge = width > LARGE;
  const roof = width > VAST ? LEAD : TILES[Math.floor(seed * 17) % TILES.length]!;
  const eaves = Math.max(3.2, Math.min(15, width * 0.4));
  const [body, length] = [width * (isLarge ? 0.92 : 0.96), depth * 0.9];
  const back = -length / 2 + depth * 0.03;

  /** Glass with a plaster frame. `side` turns it to face along x. */
  const window = (x: number, y: number, z: number, size: readonly [number, number], turn: number): void => {
    const rotation = [0, turn, 0] as const;
    model
      .extrude(arch(size[0] + 0.36, size[1] + 0.36), 0.16, { at: [x, y - 0.18, z], color: TRIM, rotation })
      .extrude(arch(size[0], size[1]), 0.24, { at: [x, y, z], color: GLASS, rotation });
  };
  const cross = (x: number, y: number, z: number, size: number): void => {
    model
      .box([size * 0.12, size, size * 0.12], { at: [x, y + size / 2, z], color: GOLD })
      .box([size * 0.6, size * 0.12, size * 0.12], { at: [x, y + size * 0.66, z], color: GOLD });
  };
  const dome = (x: number, z: number, base: number, radius: number, sides: number): void => {
    const drum = radius * 0.95;
    model
      .cylinder(radius * 0.94, radius * 0.94, drum, sides * 2, { at: [x, base + drum / 2, z], color: wall })
      .cylinder(radius * 1.05, radius * 1.05, radius * 0.1, sides * 2, { at: [x, base + drum, z], color: TRIM })
      .lathe(
        Array.from({ length: 10 }, (_, step) => {
          const angle = (step / 9) * (Math.PI / 2);
          return [radius * 1.02 * Math.cos(angle), base + drum + radius * 0.94 * Math.sin(angle)] as const;
        }),
        32,
        { at: [x, 0, z], color: roof },
      )
      .cylinder(radius * 0.1, radius * 0.14, radius * 0.22, 8, {
        at: [x, base + drum + radius, z],
        color: TRIM,
      });
    for (let opening = 0; opening < sides; opening += 1) {
      const turn = ((opening + 0.5) / sides) * Math.PI * 2;
      const [dx, dz] = [Math.sin(turn), Math.cos(turn)];
      window(x + dx * radius * 0.92, base + drum * 0.18, z + dz * radius * 0.92, [radius * 0.26, drum * 0.62], turn);
    }
    cross(x, base + drum + radius * 1.08, z, Math.max(0.7, radius * 0.4));
  };

  // Walls on a stone base, under a cornice.
  model
    .box([body + 0.3, 0.7, length + 0.3], { at: [0, 0.35, 0], color: '#aaa294' })
    .box([body, eaves, length], { at: [0, eaves / 2, 0], color: wall })
    .box([body + 0.7, 0.4, length + 0.7], { at: [0, eaves, 0], color: TRIM })
    .box([body + 0.3, 0.3, length + 0.3], { at: [0, eaves * 0.55, 0], color: TRIM });

  // Low roofs over the aisles, a tall gable over the nave and another across it.
  const nave = body * 0.44;
  const rise = eaves * 0.3;
  model
    .gable(body + 0.6, body * 0.13, length + 0.4, { at: [0, eaves + 0.2, 0], color: roof })
    .gable(body - 0.4, body * 0.13 - 0.35, length + 0.6, { at: [0, eaves + 0.2, 0], color: wall })
    .box([nave, rise, length], { at: [0, eaves + rise / 2, 0], color: wall })
    .gable(nave + 0.8, nave * 0.3, length + 0.6, { at: [0, eaves + rise, 0], color: roof })
    .gable(nave - 0.2, nave * 0.3 - 0.3, length + 0.8, { at: [0, eaves + rise, 0], color: wall });
  if (hasDome) {
    model
      .box([body, rise, nave], { at: [0, eaves + rise / 2, back * 0.12], color: wall })
      .gable(nave + 0.8, nave * 0.3, body + 0.6, {
        at: [0, eaves + rise, back * 0.12],
        color: roof,
        rotation: [0, Math.PI / 2, 0],
      });
    dome(0, back * 0.12, eaves + rise + nave * 0.22, nave * 0.55, isLarge ? 12 : 8);
  }

  // The apse behind the altar.
  const apse = body * 0.2;
  const half = (outline: ReadonlyArray<readonly [number, number]>, color: string): void => {
    const shell = new LatheGeometry(
      outline.map(([x, y]) => new Vector2(x, y)),
      16,
      Math.PI / 2,
      Math.PI,
    );
    model.part(shell, { at: [0, 0, -length / 2], color });
  };
  half(
    [
      [apse, 0],
      [apse, eaves * 0.86],
    ],
    wall,
  );
  half(
    [
      [apse + 0.3, eaves * 0.86],
      [0, eaves * 0.86 + apse * 0.6],
    ],
    roof,
  );

  // Windows down both sides.
  const bays = Math.max(2, Math.floor(length / 5.2));
  const tall = Math.min(3.4, eaves * 0.36);
  for (let bay = 0; bay < bays; bay += 1) {
    const z = -length / 2 + ((bay + 0.5) * length) / bays;
    for (const side of [-1, 1]) {
      const turn = (side * Math.PI) / 2;
      window(side * (body / 2), Math.min(2, eaves * 0.24), z, [Math.min(1.2, tall * 0.42), tall], turn);
      if (isLarge) window(side * (body / 2), eaves * 0.63, z, [0.9, eaves * 0.24], turn);
    }
  }

  // The front: a porch with arches, the door, a round window above.
  const front = length / 2;
  const door = Math.max(Math.min(1.8, body * 0.2), Math.min(3.8, body * 0.12));
  const doorHeight = Math.min(6.4, eaves * 0.46);
  model
    .extrude(arch(door + 0.7, doorHeight + 0.4), 0.3, { at: [0, 0, front], color: TRIM })
    .extrude(arch(door, doorHeight), 0.4, { at: [0, 0, front], color: WOOD })
    .cylinder(nave * 0.16 + 0.2, nave * 0.16 + 0.2, 0.3, 24, {
      at: [0, eaves + rise * 0.7, front + 0.3],
      color: TRIM,
      rotation: [Math.PI / 2, 0, 0],
    })
    .cylinder(nave * 0.16, nave * 0.16, 0.4, 24, {
      at: [0, eaves + rise * 0.7, front + 0.3],
      color: GLASS,
      rotation: [Math.PI / 2, 0, 0],
    });
  if (body > 9) {
    for (const side of [-1, 1]) {
      window(side * body * 0.3, 0.1, front, [door * 0.62, doorHeight * 0.8], 0);
      window(side * body * 0.3, eaves * 0.62, front, [door * 0.5, eaves * 0.24], 0);
    }
  }
  for (let step = 0; step < 3; step += 1) {
    model.box([door + 3 - step * 0.7, 0.16, 1.8 - step * 0.45], {
      at: [0, 0.08 + step * 0.16, front + (1.8 - step * 0.45) / 2],
      color: '#c4bdae',
    });
  }

  /** A square bell tower with open arches under a small dome. */
  const tower = (x: number, z: number, size: number, height: number): void => {
    model
      .box([size, height * 0.68, size], { at: [x, height * 0.34, z], color: wall })
      .box([size + 0.4, 0.3, size + 0.4], { at: [x, height * 0.68, z], color: TRIM })
      .box([size + 0.3, 0.26, size + 0.3], { at: [x, eaves, z], color: TRIM })
      .box([size + 0.4, 0.3, size + 0.4], { at: [x, height * 0.92, z], color: TRIM })
      .box([size * 0.5, height * 0.22, size * 0.5], { at: [x, height * 0.79, z], color: GLASS });
    for (const [dx, dz] of [
      [-1, -1],
      [-1, 1],
      [1, -1],
      [1, 1],
    ] as const) {
      model.box([size * 0.24, height * 0.24, size * 0.24], {
        at: [x + dx * size * 0.38, height * 0.8, z + dz * size * 0.38],
        color: wall,
      });
    }
    model.lathe(
      [
        [size * 0.56, height * 0.93],
        [size * 0.5, height * 0.93 + size * 0.32],
        [size * 0.3, height * 0.93 + size * 0.66],
        [0, height * 0.93 + size * 0.86],
      ],
      16,
      { at: [x, 0, z], color: roof },
    );
    cross(x, height * 0.93 + size * 0.84, z, size * 0.4);
    window(x, height * 0.3, z + size / 2, [size * 0.24, height * 0.14], 0);
  };
  if (isLarge) {
    const size = Math.min(6, body * 0.18);
    for (const side of [-1, 1]) tower(side * (body / 2 - size * 0.42), front - size * 0.42, size, eaves * 2.1);
    if (hasDome) {
      for (const [dx, dz] of [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
      ] as const) {
        dome(dx * body * 0.36, back * 0.12 + dz * nave * 0.95, eaves + body * 0.03, nave * 0.19, 8);
      }
    }
  } else if (body > 5) {
    // A bell gable over the door is enough for a parish church.
    const [span, base] = [nave * 0.62, eaves + rise + nave * 0.3];
    model
      .box([span, 1.9, 0.5], { at: [0, base + 0.5, front - 0.2], color: wall })
      .gable(span + 0.3, 0.6, 0.7, { at: [0, base + 1.45, front - 0.2], color: roof });
    window(0, base - 0.1, front - 0.05, [span * 0.4, 1.3], 0);
    cross(0, base + 2, front - 0.2, 0.9);
  } else if (!hasDome) {
    cross(0, eaves + rise + nave * 0.3, front - 0.2, 0.9);
  }
  return model.build();
}
