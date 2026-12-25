import { CAR_AXLE } from '@deliveras/shared';
import { Shape, Vector2, type BufferGeometry } from 'three';
import { ModelBuilder } from '../world/model-builder.ts';

/** One part per material. All face -z with the wheels on y = 0, like the riders. */
export interface CarModel {
  /** White: the car's own colour paints it. */
  paint: BufferGeometry;
  glass: BufferGeometry;
  /** Bumpers, mirrors, plates. */
  trim: BufferGeometry;
  /** One wheel round its own middle, with the axle along x. It goes to every place in `WHEEL_PLACES`. */
  wheel: BufferGeometry;
  headlights: BufferGeometry;
  taillights: BufferGeometry;
}

const WHEEL = { radius: 0.31, width: 0.21, arch: 0.37, front: -CAR_AXLE, rear: CAR_AXLE, track: 0.74 } as const;
export const WHEEL_RADIUS = WHEEL.radius;
/** Holes in the rim. They show that the wheel turns. */
const RIM_HOLES = 5;
export const WHEEL_PLACES = [WHEEL.front, WHEEL.rear].flatMap((z) =>
  [-1, 1].map((side) => ({ at: [side * WHEEL.track, WHEEL.radius, z] as const, isFront: z === WHEEL.front })),
);
const HALF_WIDTH = 0.84;
const ROOF_HALF_WIDTH = 0.6;
const BELT = 0.93;
const ROOF = 1.42;

type Outline = ReadonlyArray<readonly [z: number, y: number]>;

const toShape = (outline: Outline): Shape => new Shape(outline.map(([z, y]) => new Vector2(z, y)));
/** Extrusions run along z; the car's side view has to face x. */
const SIDEWAYS = [0, -Math.PI / 2, 0] as const;

function bodyShape(): Shape {
  const { front, rear, radius, arch } = WHEEL;
  const shape = new Shape();
  shape.moveTo(-2.02, 0.3);
  shape.absarc(front, radius, arch, Math.PI, 0, true);
  shape.lineTo(rear - arch, 0.2);
  shape.absarc(rear, radius, arch, Math.PI, 0, true);
  shape.lineTo(1.98, 0.3);
  shape.quadraticCurveTo(2.07, 0.55, 2, 0.82);
  shape.quadraticCurveTo(1.96, 0.96, 1.8, 0.99);
  shape.lineTo(-0.9, BELT + 0.02);
  shape.quadraticCurveTo(-1.7, 0.86, -1.95, 0.7);
  shape.quadraticCurveTo(-2.08, 0.52, -2.02, 0.3);
  return shape;
}

const GLASS_OUTLINE: Outline = [
  [-1.02, BELT - 0.03],
  [-0.3, ROOF - 0.05],
  [1.24, ROOF - 0.05],
  [1.78, BELT + 0.02],
];
const ROOF_OUTLINE: Outline = [
  [-0.42, ROOF - 0.06],
  [-0.2, ROOF + 0.01],
  [0.5, ROOF + 0.04],
  [1.22, ROOF + 0.005],
  [1.32, ROOF - 0.07],
];
/** Side pillars: windscreen, between the doors, behind the rear door. */
const PILLARS: readonly Outline[] = [
  [
    [-1.08, BELT - 0.03],
    [-0.99, BELT - 0.03],
    [-0.28, ROOF - 0.04],
    [-0.38, ROOF - 0.04],
  ],
  [
    [0.32, BELT - 0.03],
    [0.43, BELT - 0.03],
    [0.4, ROOF - 0.04],
    [0.31, ROOF - 0.04],
  ],
  [
    [1.18, BELT - 0.03],
    [1.8, BELT - 0.03],
    [1.3, ROOF - 0.04],
    [1.08, ROOF - 0.04],
  ],
];

/** The cabin narrows towards the roof, the nose and tail narrow towards their ends. */
function shapeBody(geometry: BufferGeometry): BufferGeometry {
  const position = geometry.getAttribute('position');
  for (let index = 0; index < position.count; index += 1) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
    const lean = y > BELT ? 1 - ((y - BELT) / (ROOF - BELT)) * (1 - ROOF_HALF_WIDTH / (HALF_WIDTH - 0.06)) : 1;
    const nose = 1 - 0.13 * Math.max(0, (Math.abs(z) - 1.2) / 0.85) ** 2;
    position.setX(index, x * lean * nose);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function build(model: ModelBuilder): BufferGeometry {
  return new ModelBuilder({ smooth: true }).part(shapeBody(model.build()), { at: [0, 0, 0], color: 'white' }).build();
}

function buildWheel(): BufferGeometry {
  const flat = { at: [0, 0, 0], rotation: [0, 0, Math.PI / 2] } as const;
  const wheel = new ModelBuilder({ smooth: true })
    .cylinder(WHEEL.radius, WHEEL.radius, WHEEL.width, 22, { ...flat, color: '#131415' })
    .cylinder(0.2, 0.2, WHEEL.width + 0.02, 18, { ...flat, color: '#8b8f92' })
    .cylinder(0.06, 0.06, WHEEL.width + 0.04, 10, { ...flat, color: '#3a3d3f' });
  for (let hole = 0; hole < RIM_HOLES; hole += 1) {
    const angle = (hole / RIM_HOLES) * Math.PI * 2;
    wheel.box([WHEEL.width + 0.03, 0.07, 0.075], {
      at: [0, Math.cos(angle) * 0.13, Math.sin(angle) * 0.13],
      color: '#242628',
      rotation: [angle, 0, 0],
    });
  }
  return wheel.build();
}

/** A compact Greek-street hatchback, used until real scanned models are dropped in. */
export function createCarModel(): CarModel {
  const origin = { at: [0, 0, 0], color: 'white', rotation: SIDEWAYS } as const;
  const paint = new ModelBuilder()
    .extrude(bodyShape(), HALF_WIDTH * 2, origin, 0.09, 10)
    .extrude(toShape(ROOF_OUTLINE), (HALF_WIDTH - 0.06) * 2, origin, 0.02);
  for (const pillar of PILLARS) {
    for (const side of [-1, 1]) {
      paint.extrude(toShape(pillar), 0.05, { ...origin, at: [side * (HALF_WIDTH - 0.075), 0, 0] });
    }
  }
  const glass = new ModelBuilder().extrude(toShape(GLASS_OUTLINE), (HALF_WIDTH - 0.07) * 2, origin, 0.01);

  const trim = new ModelBuilder({ smooth: true })
    .roundedBox([1.5, 0.2, 0.14], 0.05, { at: [0, 0.4, -2.03], color: '#1c1d1e' })
    .roundedBox([1.5, 0.2, 0.14], 0.05, { at: [0, 0.42, 2.03], color: '#1c1d1e' })
    .box([0.9, 0.09, 0.04], { at: [0, 0.62, -2.035], color: '#0b0c0d' })
    .box([0.5, 0.11, 0.02], { at: [0, 0.42, -2.11], color: '#e8e8e4' })
    .box([0.5, 0.11, 0.02], { at: [0, 0.6, 2.07], color: '#e8e8e4' })
    .box([1.5, 0.12, 3.4], { at: [0, 0.24, 0], color: '#0e0f10' });
  for (const side of [-1, 1]) {
    trim.roundedBox([0.17, 0.11, 0.09], 0.03, { at: [side * 0.88, 1, -0.72], color: '#17181a' });
    trim.box([0.012, 0.012, 2.5], { at: [side * 0.846, 0.62, 0.1], color: '#1c1d1e' });
  }
  const headlights = new ModelBuilder({ smooth: true });
  const taillights = new ModelBuilder({ smooth: true });
  for (const side of [-1, 1]) {
    headlights.roundedBox([0.34, 0.15, 0.1], 0.04, {
      at: [side * 0.54, 0.64, -1.985],
      color: 'white',
      rotation: [0.25, 0, 0],
    });
    taillights.roundedBox([0.24, 0.24, 0.08], 0.03, { at: [side * 0.6, 0.78, 1.985], color: 'white' });
  }
  return {
    paint: build(paint),
    glass: build(glass),
    trim: trim.build(),
    wheel: buildWheel(),
    headlights: headlights.build(),
    taillights: taillights.build(),
  };
}

/** A few boxes for cars too far away to tell. */
export function createDistantCar(): BufferGeometry {
  return new ModelBuilder()
    .extrude(
      toShape([
        [-2, 0.3],
        [1.98, 0.3],
        [2, 0.9],
        [1.75, 1],
        [1.25, ROOF],
        [-0.3, ROOF],
        [-1, 0.95],
        [-1.95, 0.7],
      ]),
      1.6,
      { at: [0, 0, 0], color: 'white', rotation: SIDEWAYS },
    )
    .box([1.62, 0.3, 1.9], { at: [0, 1.15, 0.38], color: '#15191c' })
    .box([1.62, 0.34, 3.2], { at: [0, 0.2, 0], color: '#101112' })
    .build();
}
