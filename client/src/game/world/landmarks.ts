import type { Landmark } from '@deliveras/shared';
import { Path, Shape, type BufferGeometry } from 'three';
import { ModelBuilder } from './model-builder.ts';

const MARBLE = '#d8d2c4';
const MARBLE_SHADE = '#b9b2a3';
const BRONZE = '#3f4a43';
const OCHRE = '#c9a36a';
const TRIM = '#ddd5c4';
const STONE = '#a8966f';
const STONE_SHADE = '#94835f';

export interface FountainModel {
  stone: BufferGeometry;
  /** Still water in the basin and the bowls. */
  water: BufferGeometry;
  /** Thin curtains that fall from bowl to bowl. */
  falls: BufferGeometry;
}

/** The twin fountains of Plateia Georgiou: marble basin, two bronze bowls, a figure on top. `radius` is the outer step. */
export function createFountain(radius: number): FountainModel {
  const basin = radius - 0.55;
  const stone = new ModelBuilder({ smooth: true })
    .lathe(
      [
        [radius, 0],
        [radius, 0.16],
        [radius - 0.06, 0.2],
        [basin + 0.1, 0.2],
        [basin + 0.1, 0.32],
        [basin, 0.38],
        [basin - 0.04, 0.8],
        [basin + 0.06, 0.88],
        [basin + 0.08, 0.98],
        [basin, 1.04],
        [basin - 0.38, 1.04],
        [basin - 0.42, 0.98],
        [basin - 0.42, 0.3],
      ],
      48,
      { at: [0, 0, 0], color: MARBLE },
    )
    .lathe(
      [
        [1.25, 0.3],
        [1.25, 0.95],
        [1.1, 1.05],
        [0.8, 1.15],
        [0.72, 1.7],
        [0.8, 1.85],
      ],
      24,
      { at: [0, 0, 0], color: MARBLE_SHADE },
    )
    .lathe(
      [
        [0.55, 1.8],
        [0.42, 2],
        [0.5, 2.3],
        [1.2, 2.55],
        [2, 2.95],
        [2.12, 3.1],
        [2.02, 3.12],
        [1.8, 3],
        [0.4, 2.86],
        [0.3, 3.1],
        [0.36, 3.6],
        [0.26, 4],
        [0.7, 4.2],
        [1.12, 4.45],
        [1.2, 4.56],
        [1.1, 4.57],
        [0.9, 4.48],
        [0.22, 4.42],
        [0.24, 4.7],
        [0.17, 4.9],
      ],
      36,
      { at: [0, 0, 0], color: BRONZE },
    )
    // The small figure: robe, shoulders, arm with a jug, head.
    .lathe(
      [
        [0.24, 4.88],
        [0.2, 5.2],
        [0.13, 5.5],
        [0.17, 5.72],
        [0.08, 5.82],
      ],
      14,
      { at: [0, 0, 0], color: BRONZE },
    )
    .sphere(0.095, { at: [0, 5.92, 0], color: BRONZE })
    .limb([0.14, 5.68, 0], [0.3, 5.92, 0.06], 0.035, BRONZE)
    .limb([-0.14, 5.68, 0], [-0.22, 5.42, 0.08], 0.035, BRONZE);
  // Four winged lions lie round the foot.
  for (let corner = 0; corner < 4; corner += 1) {
    const turn = (corner + 0.5) * (Math.PI / 2);
    const at = (out: number, y: number): [number, number, number] => [Math.sin(turn) * out, y, Math.cos(turn) * out];
    const beside = (out: number, y: number, aside: number): [number, number, number] => [
      Math.sin(turn) * out + Math.cos(turn) * aside,
      y,
      Math.cos(turn) * out - Math.sin(turn) * aside,
    ];
    stone
      .roundedBox([0.72, 0.7, 1.15], 0.06, { at: at(1.72, 0.65), color: MARBLE_SHADE, rotation: [0, turn, 0] })
      // Haunches, chest, mane, head and muzzle.
      .sphere(0.25, { at: at(1.42, 1.22), color: BRONZE, stretch: [1, 0.95, 1.1] })
      .limb(at(1.45, 1.26), at(1.95, 1.5), 0.17, BRONZE)
      .sphere(0.21, { at: at(2.02, 1.72), color: BRONZE })
      .sphere(0.135, { at: at(2.16, 1.78), color: BRONZE })
      .limb(at(2.2, 1.73), at(2.3, 1.71), 0.06, BRONZE);
    for (const side of [-1, 1]) {
      stone
        .limb(beside(2, 1.45, side * 0.12), beside(2.12, 1.04, side * 0.13), 0.055, BRONZE)
        .limb(beside(2.1, 1.03, side * 0.13), beside(2.22, 1.03, side * 0.13), 0.05, BRONZE)
        .limb(beside(1.4, 1.1, side * 0.2), beside(1.75, 1.04, side * 0.22), 0.07, BRONZE);
      // Folded wings: a fan of feathers.
      for (let feather = 0; feather < 5; feather += 1) {
        stone.limb(
          beside(1.85, 1.62, side * 0.17),
          beside(1.62 - feather * 0.13, 2.12 - feather * 0.13, side * 0.27),
          0.04,
          BRONZE,
        );
      }
    }
  }

  const water = new ModelBuilder({ smooth: true })
    .cylinder(basin - 0.4, basin - 0.4, 0.02, 48, { at: [0, 0.86, 0], color: 'white' })
    .cylinder(1.86, 1.86, 0.02, 32, { at: [0, 3.05, 0], color: 'white' })
    .cylinder(0.98, 0.98, 0.02, 24, { at: [0, 4.52, 0], color: 'white' });
  const falls = new ModelBuilder({ smooth: true })
    .lathe(
      [
        [2.32, 0.86],
        [2.28, 1.8],
        [2.2, 2.6],
        [2.12, 3.08],
      ],
      48,
      { at: [0, 0, 0], color: 'white' },
    )
    .lathe(
      [
        [1.38, 3.06],
        [1.32, 3.9],
        [1.2, 4.54],
      ],
      32,
      { at: [0, 0, 0], color: 'white' },
    );
  return { stone: stone.build(), water: water.build(), falls: falls.build() };
}

/** A wall outline with a row of arched openings cut out of it. */
function arcade(width: number, height: number, arches: number, opening: number, sill: number, spring: number): Shape {
  const half = width / 2;
  const wall = new Shape();
  wall.moveTo(-half, 0).lineTo(half, 0).lineTo(half, height).lineTo(-half, height).closePath();
  for (let arch = 0; arch < arches; arch += 1) {
    const middle = -half + ((arch + 0.5) * width) / arches;
    const hole = new Path();
    hole.moveTo(middle - opening / 2, sill);
    hole.lineTo(middle - opening / 2, spring);
    hole.absarc(middle, spring, opening / 2, Math.PI, 0, true);
    hole.lineTo(middle + opening / 2, sill);
    hole.closePath();
    wall.holes.push(hole);
  }
  return wall;
}

/** The Apollon theatre (Ernst Ziller, 1872). Origin: middle of the footprint, front towards +z. */
export function createTheatre([width, depth]: readonly [number, number]): BufferGeometry {
  const front = depth / 2;
  const [ground, top, porch, thick] = [5.7, 11.9, 3.6, 0.6] as const;
  const arches = 5;
  const step = width / arches;
  const glass = '#1d2a33';
  const model = new ModelBuilder({ smooth: true })
    .box([width, top, depth - porch], { at: [0, top / 2, -porch / 2], color: OCHRE })
    // Two storeys of arches in front: an open porch below, a loggia above.
    .extrude(arcade(width, ground, arches, 2.5, 0, 3.3), thick, { at: [0, 0, front - thick / 2], color: OCHRE }, 0, 12)
    .extrude(
      arcade(width, top - ground, arches, 2, 0.95, 3.4),
      thick,
      { at: [0, ground, front - thick / 2], color: OCHRE },
      0,
      12,
    )
    .box([thick, top, porch], { at: [-width / 2 + thick / 2, top / 2, front - porch / 2], color: OCHRE })
    .box([thick, top, porch], { at: [width / 2 - thick / 2, top / 2, front - porch / 2], color: OCHRE })
    .box([width, 0.3, porch], { at: [0, ground - 0.15, front - porch / 2], color: TRIM })
    .box([width, 0.3, porch], { at: [0, top - 0.15, front - porch / 2], color: TRIM })
    // Marble base, string course, main cornice.
    .box([width + 0.3, 0.24, porch + 0.5], { at: [0, 0.12, front - porch / 2 + 0.2], color: MARBLE })
    .box([width + 0.35, 0.34, 0.95], { at: [0, ground + 0.02, front - 0.2], color: TRIM })
    .box([width + 0.2, 0.14, 0.8], { at: [0, ground - 0.24, front - 0.2], color: TRIM })
    .box([width + 0.3, 0.24, 0.8], { at: [0, top - 0.62, front - 0.22], color: TRIM })
    .box([width + 0.9, 0.36, depth + 0.7], { at: [0, top + 0.08, 0], color: TRIM })
    .box([width + 0.5, 0.2, depth + 0.4], { at: [0, top - 0.2, 0], color: TRIM })
    // Tiled roof behind the parapet, raised over the middle.
    .gable(width - 0.4, 2.6, depth - 1.6, { at: [0, top + 0.24, -0.5], color: '#9c5238' })
    .box([width, 0.9, 0.3], { at: [0, top + 0.7, front - 0.15], color: OCHRE })
    .box([width + 0.2, 0.16, 0.44], { at: [0, top + 1.2, front - 0.15], color: TRIM });
  for (let pier = 0; pier <= arches; pier += 1) {
    const x = Math.max(-width / 2 + 0.32, Math.min(width / 2 - 0.32, -width / 2 + pier * step));
    model
      // Ionic half columns upstairs, plain pilasters below, an urn on top.
      .cylinder(0.24, 0.28, 3.9, 16, { at: [x, ground + 2.85, front + 0.08], color: TRIM })
      .box([0.72, 0.26, 0.5], { at: [x, ground + 4.92, front + 0.08], color: TRIM })
      .box([0.7, 0.8, 0.5], { at: [x, ground + 0.55, front + 0.08], color: TRIM })
      .box([0.62, ground - 0.5, 0.2], { at: [x, ground / 2, front + 0.06], color: '#d3b27e' })
      .box([0.8, 0.26, 0.3], { at: [x, 3.3, front + 0.08], color: TRIM })
      .lathe(
        [
          [0.2, 0],
          [0.12, 0.12],
          [0.3, 0.45],
          [0.28, 0.62],
          [0.1, 0.72],
          [0, 0.9],
        ],
        12,
        { at: [x, top + 1.28, front - 0.15], color: TRIM },
      );
    if (pier === arches) continue;
    const middle = -width / 2 + (pier + 0.5) * step;
    model
      // Doors and tall windows at the back of the porch and the loggia.
      .box([1.9, 3.4, 0.12], { at: [middle, 1.94, front - porch + 0.02], color: '#4a2f1f' })
      .box([1.5, 0.8, 0.14], { at: [middle, 3.1, front - porch + 0.03], color: glass })
      .box([1.6, 3.3, 0.12], { at: [middle, ground + 1.9, front - porch + 0.02], color: glass })
      .box([1.84, 0.14, 0.18], { at: [middle, ground + 3.6, front - porch + 0.04], color: TRIM });
    // Balustrade between the columns.
    model.box([2.1, 0.12, 0.3], { at: [middle, ground + 1.02, front - 0.3], color: TRIM });
    for (let baluster = 0; baluster < 7; baluster += 1) {
      model.cylinder(0.06, 0.09, 0.72, 8, {
        at: [middle - 0.86 + baluster * 0.287, ground + 0.6, front - 0.02],
        color: TRIM,
      });
    }
  }
  // Windows along both sides.
  const windows = Math.floor((depth - porch - 3) / 3.6);
  for (let window = 0; window < windows; window += 1) {
    const z = front - porch - 2.6 - window * 3.6;
    for (const side of [-1, 1]) {
      for (const y of [2.5, ground + 2.3]) {
        model
          .box([0.1, 2.9, 1.7], { at: [side * (width / 2 + 0.01), y, z], color: TRIM })
          .box([0.12, 2.5, 1.3], { at: [side * (width / 2 + 0.03), y, z], color: glass })
          .box([0.3, 0.14, 2], { at: [side * (width / 2 + 0.12), y + 1.52, z], color: TRIM });
      }
    }
  }
  return model.build();
}

/** Origin: centre of the hill, with its foot on the ground around. */
export function createCastle(): BufferGeometry {
  const model = new ModelBuilder()
    .cylinder(70, 150, 34, 24, { at: [0, 15, 0], color: '#5f6a3c' })
    .cylinder(58, 78, 10, 20, { at: [2, 36, 2], color: '#6c7345' });
  const top = 40;
  const wall = (x: number, z: number, length: number, rotY: number): void => {
    const [dx, dz] = [Math.cos(rotY), -Math.sin(rotY)];
    model.box([length, 13, 4], { at: [x, top + 5, z], color: STONE, rotation: [0, rotY, 0] });
    for (let offset = -length / 2 + 2; offset < length / 2; offset += 4) {
      model.box([2, 2, 4], {
        at: [x + dx * offset, top + 12.4, z + dz * offset],
        color: STONE,
        rotation: [0, rotY, 0],
      });
    }
  };
  wall(0, -40, 84, 0);
  wall(0, 40, 84, 0);
  wall(-42, 0, 80, Math.PI / 2);
  wall(42, 0, 80, Math.PI / 2);
  for (const [x, z] of [
    [-42, -40],
    [42, -40],
    [-42, 40],
    [42, 40],
    [4, -42],
  ] as const) {
    model
      .cylinder(7, 8, 22, 14, { at: [x, top + 9, z], color: STONE_SHADE })
      .cylinder(7.7, 7.7, 2.6, 14, { at: [x, top + 21, z], color: STONE });
  }
  // Keep, with the flag.
  return model
    .box([22, 27, 20], { at: [16, top + 13, 8], color: STONE })
    .box([24, 2.4, 22], { at: [16, top + 27, 8], color: STONE_SHADE })
    .cylinder(0.3, 0.3, 14, 6, { at: [16, top + 35, 8], color: '#c8c8c8' })
    .box([8, 4.6, 0.2], { at: [20.2, top + 39, 8], color: '#1f4f9f' })
    .box([8, 0.9, 0.3], { at: [20.2, top + 39, 8], color: '#e8e8e8' })
    .build();
}

/** Used when the map does not say how big a landmark is. */
export const DEFAULT_SIZE = {
  fountain: [10.8, 10.8],
  theatre: [19, 30],
  church: [12, 20],
  odeon: [32, 30],
} as const satisfies Partial<Record<Landmark['kind'], readonly [number, number]>>;
