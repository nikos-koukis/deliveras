import { BufferGeometry, Float32BufferAttribute, MathUtils } from 'three';
import { ModelBuilder } from './model-builder.ts';

/** The lighthouse of Patras, on its round stone base. */
export function createLighthouse(): BufferGeometry {
  return new ModelBuilder({ smooth: true })
    .cylinder(8.6, 9.4, 2.6, 32, { at: [0, 1, 0], color: '#b9b3a4' })
    .cylinder(1.9, 2.7, 10, 24, { at: [0, 7.2, 0], color: '#e2ddd0' })
    .cylinder(2.9, 2.2, 0.8, 24, { at: [0, 12.2, 0], color: '#cfc8b8' })
    .cylinder(2.8, 2.8, 0.9, 24, { at: [0, 13, 0], color: '#2d3842' })
    .cylinder(1.4, 1.4, 2.4, 16, { at: [0, 14.4, 0], color: '#e8d9a0' })
    .cone(2, 1.7, 16, { at: [0, 16.4, 0], color: '#5b6a62' })
    .build();
}

/** The ferry to Italy. Origin: the waterline amidships, bow towards -z. */
export function createFerry(): BufferGeometry {
  const model = new ModelBuilder({ smooth: true })
    // Hull, superstructure, bridge, funnel
    .roundedBox([25, 10, 150], 3, { at: [0, 2.6, 0], color: '#173a6b' })
    .box([25.4, 1.2, 146], { at: [0, 7.6, 0], color: '#d8d8d4' })
    .roundedBox([23, 11, 112], 1.2, { at: [0, 13, 6], color: '#dfdfda' })
    .roundedBox([20, 6, 74], 1, { at: [0, 21, 2], color: '#e6e6e2' })
    .roundedBox([22, 3.4, 9], 0.8, { at: [0, 25, -30], color: '#e6e6e2' })
    .roundedBox([7, 9, 11], 1.4, { at: [0, 28, 36], color: '#a02a22' });
  for (const [y, length, half] of [
    [10.5, 104, 11.55],
    [13.6, 104, 11.55],
    [16.6, 104, 11.55],
    [21.4, 68, 10.05],
  ] as const) {
    for (const side of [-1, 1]) {
      model.box([0.1, 1.1, length], { at: [side * half, y, 5], color: '#1c2833' });
    }
  }
  return model.build();
}

/** The Rio–Antirrio bridge, up the gulf to the north-east. Origin: middle of the deck, along x. */
export function createBridge(): BufferGeometry {
  const model = new ModelBuilder().box([1500, 3, 14], { at: [0, 30, 0], color: '#c9cdd0' });
  for (const x of [-480, -160, 160, 480]) {
    model.cylinder(13, 20, 30, 12, { at: [x, 14, 0], color: '#b4b8ba' });
    for (const side of [-1, 1]) {
      model
        .box([5, 76, 5], { at: [x, 66, side * 9], color: '#d5d8da', rotation: [side * -0.2, 0, 0] })
        .box([5, 76, 5], { at: [x, 66, side * 9], color: '#d5d8da', rotation: [0, 0, side * 0.12] });
      for (let cable = 1; cable <= 9; cable += 1) {
        const [reach, height] = [cable * 16, 34 + cable * 7];
        model.box([Math.hypot(reach, height), 0.7, 0.7], {
          at: [x + (side * reach) / 2, 31 + height / 2, 0],
          color: '#dfe2e4',
          rotation: [0, 0, -side * Math.atan2(height, reach)],
        });
      }
    }
  }
  return model.build();
}

const hash = (x: number, z: number): number => {
  const value = Math.sin(x * 127.1 + z * 311.7) * 43_758.5453;
  return value - Math.floor(value);
};
function noise(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [MathUtils.smootherstep(x - i, 0, 1), MathUtils.smootherstep(z - j, 0, 1)];
  return MathUtils.lerp(
    MathUtils.lerp(hash(i, j), hash(i + 1, j), u),
    MathUtils.lerp(hash(i, j + 1), hash(i + 1, j + 1), u),
    v,
  );
}
/** Sharp crests with softer slopes, like limestone mountains. */
function ridges(x: number, z: number): number {
  let [sum, weight, scale] = [0, 0.5, 1];
  for (let octave = 0; octave < 5; octave += 1) {
    sum += weight * (1 - Math.abs(noise(x * scale + octave * 7.3, z * scale) * 2 - 1)) ** 1.6;
    weight *= 0.48;
    scale *= 2.1;
  }
  return sum;
}

/** A mountain range `width` long and `depth` deep that starts at z = 0 and rises towards -z. */
export function createMountains(width: number, depth: number, height: number, seed: number): BufferGeometry {
  const [columns, rows] = [150, 26];
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const [u, v] = [column / columns, row / rows];
      const x = (u - 0.5) * width;
      const envelope =
        MathUtils.smoothstep(v, 0, 0.75) *
        (0.55 + 0.45 * noise(u * 5 + seed, 1.5)) *
        Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.88));
      const y = -6 + height * envelope * (0.35 + 0.75 * ridges(u * (width / 620) + seed, v * (depth / 620)));
      positions.push(x, y, -v * depth);
      if (row === rows || column === columns) continue;
      const a = row * (columns + 1) + column;
      const b = a + columns + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
