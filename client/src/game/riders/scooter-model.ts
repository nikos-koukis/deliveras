import { CanvasTexture, Shape, TorusGeometry, Vector2, type BufferGeometry } from 'three';
import { ModelBuilder } from '../world/model-builder.ts';
import { createAtlas, drawPanel } from '../world/textures.ts';

/**
 * A "papaki" (step-through moped) with its rider, facing -z, wheels on y = 0.
 * `paint` takes the rider's colour, `fixed` has its own colours.
 */
export interface ScooterGeometry {
  paint: BufferGeometry;
  fixed: BufferGeometry;
  /** Centred on its axle, so it can spin. */
  wheel: BufferGeometry;
  headlight: BufferGeometry;
  taillight: BufferGeometry;
  boxLabel: CanvasTexture;
}

export const WHEEL = { radius: 0.3, front: -0.66, rear: 0.62 } as const;

const RUBBER = '#141516';
const CHROME = '#a9adaf';
const DARK = '#1e2022';
const JEANS = '#26344b';
const JACKET = '#4a4f45';
const SKIN = '#b98a68';
const SHOE = '#c9c5ba';

function createWheel(): BufferGeometry {
  const model = new ModelBuilder({ smooth: true })
    .part(new TorusGeometry(WHEEL.radius - 0.045, 0.045, 10, 30), {
      at: [0, 0, 0],
      color: RUBBER,
      rotation: [0, Math.PI / 2, 0],
    })
    .part(new TorusGeometry(WHEEL.radius - 0.092, 0.012, 6, 30), {
      at: [0, 0, 0],
      color: CHROME,
      rotation: [0, Math.PI / 2, 0],
    })
    .cylinder(0.055, 0.055, 0.12, 14, { at: [0, 0, 0], color: CHROME, rotation: [0, 0, Math.PI / 2] });
  for (let spoke = 0; spoke < 12; spoke += 1) {
    const angle = (spoke / 12) * Math.PI * 2;
    const reach = WHEEL.radius - 0.1;
    model.limb(
      [0.035 * (spoke % 2 ? 1 : -1), 0, 0],
      [0, Math.cos(angle) * reach, Math.sin(angle) * reach],
      0.0035,
      CHROME,
    );
  }
  return model.build();
}

function createFixed(): BufferGeometry {
  const model = new ModelBuilder({ smooth: true });
  for (const side of [-1, 1]) {
    model
      // Fork, rear shocks, swing arm, foot pegs
      .limb([side * 0.075, 0.95, -0.47], [side * 0.075, 0.3, WHEEL.front], 0.021, CHROME)
      .limb([side * 0.12, 0.74, 0.42], [side * 0.12, 0.32, WHEEL.rear], 0.024, CHROME)
      .limb([side * 0.09, 0.36, 0.1], [side * 0.09, 0.3, WHEEL.rear], 0.02, DARK)
      .limb([side * 0.1, 0.3, 0.02], [side * 0.29, 0.3, 0.02], 0.02, RUBBER)
      // Handlebar with grips and levers, mirrors
      .limb([side * 0.03, 1.03, -0.44], [side * 0.34, 1.07, -0.34], 0.013, CHROME)
      .limb([side * 0.23, 1.06, -0.375], [side * 0.36, 1.075, -0.33], 0.02, RUBBER)
      .limb([side * 0.2, 1.06, -0.4], [side * 0.27, 1.3, -0.42], 0.007, CHROME)
      .sphere(0.07, { at: [side * 0.3, 1.34, -0.42], color: DARK, stretch: [1, 0.72, 0.2] })
      // Rider: legs with shoes
      .limb([side * 0.09, 0.88, 0.28], [side * 0.19, 0.84, -0.13], 0.082, JEANS)
      .limb([side * 0.19, 0.83, -0.13], [side * 0.2, 0.42, 0], 0.062, JEANS)
      .limb([side * 0.2, 0.35, 0.03], [side * 0.21, 0.34, -0.13], 0.05, SHOE)
      // Arms and hands
      .limb([side * 0.2, 1.39, 0.17], [side * 0.29, 1.17, -0.03], 0.062, JACKET)
      .limb([side * 0.29, 1.17, -0.03], [side * 0.3, 1.09, -0.27], 0.05, JACKET)
      .sphere(0.047, { at: [side * 0.3, 1.09, -0.345], color: SKIN, stretch: [0.9, 0.9, 1.3] });
  }
  return (
    model
      // Engine, exhaust, stand, seat, rack, number plate
      .roundedBox([0.2, 0.22, 0.34], 0.05, { at: [0, 0.36, 0.02], color: '#6b6f72' })
      .cylinder(0.075, 0.075, 0.2, 14, { at: [0, 0.4, -0.18], color: '#5a5e60', rotation: [Math.PI / 2 - 0.15, 0, 0] })
      .limb([0.13, 0.27, 0.02], [0.15, 0.27, 0.42], 0.022, CHROME)
      .limb([0.15, 0.27, 0.42], [0.16, 0.31, 0.86], 0.042, CHROME)
      .roundedBox([0.25, 0.1, 0.62], 0.045, { at: [0, 0.8, 0.33], color: '#17181a' })
      .box([0.34, 0.02, 0.42], { at: [0, 0.83, 0.84], color: DARK })
      .box([0.17, 0.12, 0.012], { at: [0, 0.6, 0.985], color: '#e4e4e0' })
      // Speedometer and the phone that shows the order
      .sphere(0.06, { at: [0, 1.08, -0.44], color: DARK, stretch: [1, 0.5, 1] })
      .roundedBox([0.08, 0.15, 0.012], 0.005, { at: [0.12, 1.16, -0.39], color: '#0a0b0c', rotation: [-0.55, 0, 0] })
      // Torso, collar, neck, face
      .limb([0, 0.93, 0.3], [0, 1.3, 0.19], 0.158, JACKET)
      .limb([-0.13, 1.37, 0.18], [0.13, 1.37, 0.18], 0.1, JACKET)
      .cylinder(0.055, 0.075, 0.12, 12, { at: [0, 1.49, 0.14], color: SKIN, rotation: [-0.2, 0, 0] })
      .sphere(0.105, { at: [0, 1.6, 0.09], color: SKIN, stretch: [0.86, 1.1, 1] })
      .sphere(0.135, { at: [0, 1.635, 0.075], color: '#10171d', stretch: [0.82, 0.42, 0.98] })
      .build()
  );
}

/** The leg shield seen from the front: narrow at the head, wide at the shins. */
function legShield(): Shape {
  return new Shape([
    new Vector2(-0.07, 0.98),
    new Vector2(0.07, 0.98),
    new Vector2(0.2, 0.82),
    new Vector2(0.27, 0.62),
    new Vector2(0.26, 0.42),
    new Vector2(0.17, 0.33),
    new Vector2(-0.17, 0.33),
    new Vector2(-0.26, 0.42),
    new Vector2(-0.27, 0.62),
    new Vector2(-0.2, 0.82),
  ]);
}

function createPaint(): BufferGeometry {
  const white = 'white';
  const model = new ModelBuilder({ smooth: true })
    .extrude(legShield(), 0.05, { at: [0, 0, -0.38], color: white, rotation: [0.12, 0, 0] }, 0.02)
    // Spine from the head to the seat, body under the seat
    .limb([0, 0.92, -0.44], [0, 0.52, -0.16], 0.058, white)
    .limb([0, 0.52, -0.16], [0, 0.62, 0.22], 0.07, white)
    .roundedBox([0.22, 0.26, 0.56], 0.075, { at: [0, 0.64, 0.36], color: white })
    .roundedBox([0.17, 0.13, 0.34], 0.05, { at: [0, 0.68, 0.74], color: white, rotation: [-0.18, 0, 0] })
    // Headlight cowl
    .sphere(0.115, { at: [0, 0.99, -0.52], color: white, stretch: [1, 1, 1.05] })
    // Helmet
    .sphere(0.158, { at: [0, 1.665, 0.11], color: white, stretch: [0.92, 1, 1.08] })
    // Delivery box with its lid
    .roundedBox([0.48, 0.42, 0.44], 0.03, { at: [0, 1.06, 0.86], color: white })
    .roundedBox([0.5, 0.07, 0.46], 0.03, { at: [0, 1.29, 0.86], color: '#dcdcdc' });
  // Mudguards follow the wheels.
  for (const [z, from, to] of [
    [WHEEL.front, -0.75, 1.15],
    [WHEEL.rear, -1.05, 0.9],
  ] as const) {
    const steps = 7;
    const reach = WHEEL.radius + 0.045;
    for (let step = 0; step < steps; step += 1) {
      const angle = from + ((to - from) * step) / (steps - 1);
      model.roundedBox([0.13, 0.014, 0.115], 0.006, {
        at: [0, WHEEL.radius + Math.cos(angle) * reach, z + Math.sin(angle) * reach],
        color: white,
        rotation: [angle, 0, 0],
      });
    }
  }
  return model.build();
}

let shared: ScooterGeometry | undefined;

/** Built once and shared by every rider in the city. */
export function getScooterGeometry(): ScooterGeometry {
  shared ??= {
    paint: createPaint(),
    fixed: createFixed(),
    wheel: createWheel(),
    headlight: new ModelBuilder({ smooth: true })
      .sphere(0.085, { at: [0, 0.99, -0.59], color: 'white', stretch: [1, 1, 0.62] })
      .build(),
    taillight: new ModelBuilder({ smooth: true })
      .roundedBox([0.11, 0.06, 0.04], 0.015, { at: [0, 0.7, 0.93], color: 'white' })
      .build(),
    boxLabel: createAtlas([{ key: 'label', draw: drawPanel('deliveras', '#f0ede4', '#17202f') }], 256, 80, 1).texture,
  };
  return shared;
}
