import type { CarPose, WorldData } from '@deliveras/shared';
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
} from 'three';
import { cityNow } from '../../state/city-time.ts';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { ROAD_DEPTH } from '../world/road-field.ts';
import { createCarModel, createDistantCar, WHEEL_PLACES } from './car-model.ts';
import { moveOn, standing, type CarMotion } from './car-motion.ts';
import { carAt, carCount } from './traffic-view.ts';

/** What Greek streets are really parked with: mostly white, silver and grey. */
const PAINTS = [
  '#d9d9d5',
  '#d9d9d5',
  '#9da2a5',
  '#9da2a5',
  '#55595c',
  '#1a1b1d',
  '#1d2f4d',
  '#7a1a18',
  '#b5a98c',
  '#2f5a78',
  '#6e2a22',
].map((value) => new Color(value));

/** Metres from the camera: full model, then a simple one, then nothing. */
const RANGE = { detailed: 60, visible: 380 } as const;
const MAX_DETAILED = 160;
const MAX_MOVING = 256;
/** Parked cars swap models only after the camera has moved this far. */
const REFRESH_DISTANCE = 4;
/** Headlights reach the road once it is this dark. */
const BEAMS_FROM = 0.05;
const WHITE = new Color('white');

/** Above 1 the lenses glow (see the `lens` material). */
const LENS = {
  headOff: new Color(0.55, 0.57, 0.58),
  tailOff: new Color(0.22, 0.012, 0.01),
  brake: new Color(1.7, 0.02, 0.015),
} as const;

const UP = new Vector3(0, 1, 0);
const scratch = {
  position: new Vector3(),
  turn: new Quaternion(),
  scale: new Vector3(1, 1, 1),
  angles: new Euler(),
  matrix: new Matrix4(),
  ground: new Matrix4(),
  body: new Matrix4(),
  part: new Matrix4(),
  color: new Color(),
  pose: { x: 0, z: 0, rotY: 0, speed: 0, isBraking: false } satisfies CarPose as CarPose,
};
const matrixAt = (x: number, y: number, z: number, rotY: number, out: Matrix4): Matrix4 =>
  out.compose(scratch.position.set(x, y, z), scratch.turn.setFromAxisAngle(UP, rotY), scratch.scale);

/** Moves `out` by a turn and a shift in the car's own space. */
const placeOnCar = (car: Matrix4, angles: Euler, [x, y, z]: readonly [number, number, number], out: Matrix4): Matrix4 =>
  out.multiplyMatrices(
    car,
    scratch.part.compose(scratch.position.set(x, y, z), scratch.turn.setFromEuler(angles), scratch.scale),
  );

/** Leaning does not lift a car off its springs: it tilts round this height. */
const LEAN_HEIGHT = 0.3;
/** Longest step between two frames that the springs and wheels follow (seconds). */
const LONGEST_FRAME = 0.1;

/** An InstancedMesh that is filled again whenever cars move. */
class Pool {
  readonly mesh: InstancedMesh;

  constructor(geometry: BufferGeometry, material: Material, capacity: number, castShadow = false) {
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    // Cars are everywhere round the camera, so one box round all of them would never be off screen.
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = true;
    this.mesh.setColorAt(0, WHITE);
    this.mesh.count = 0;
  }

  clear(): void {
    this.mesh.count = 0;
  }

  add(matrix: Matrix4, color: Color): void {
    const index = this.mesh.count;
    if (index >= this.mesh.instanceMatrix.count) return;
    this.mesh.setMatrixAt(index, matrix);
    this.mesh.setColorAt(index, color);
    this.mesh.count = index + 1;
  }

  upload(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** The patch of light that a pair of headlights throws on the road. */
function createBeamTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (context) {
    context.filter = 'blur(9px)';
    for (const side of [-1, 1]) {
      const gradient = context.createLinearGradient(0, 250, 0, 20);
      gradient.addColorStop(0, 'rgb(255 236 200 / 0.75)');
      gradient.addColorStop(0.35, 'rgb(255 236 200 / 0.42)');
      gradient.addColorStop(1, 'rgb(255 236 200 / 0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(64 + side * 16, 250);
      context.lineTo(64 + side * 52, 20);
      context.lineTo(64 - side * 18, 20);
      context.fill();
    }
  }
  return new CanvasTexture(canvas);
}

interface ParkedCar {
  x: number;
  z: number;
  matrix: Matrix4;
  paint: Color;
}

function createPools(parked: number) {
  const model = createCarModel();
  const distant = createDistantCar();
  const paint = toCityMaterial(
    new MeshPhysicalMaterial({ roughness: 0.42, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06 }),
    { key: 'car-paint', color: 'diffuseColor.rgb *= 0.9 + 0.15 * cityNoise(vCityPosition.xz * 2.0);' },
  );
  const glass = toCityMaterial(new MeshStandardMaterial({ color: '#0d1316', roughness: 0.05, metalness: 0.55 }));
  const trim = toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }));
  const lens = toCityMaterial(new MeshStandardMaterial({ roughness: 0.15 }), {
    key: 'lens',
    head: 'vec3 lensGlow;',
    color: 'lensGlow = max(diffuseColor.rgb - 1.0, 0.0); diffuseColor.rgb = min(diffuseColor.rgb, vec3(1.0));',
    emissive: 'totalEmissiveRadiance += lensGlow;',
  });
  const plain = toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
  const beamMaterial = new MeshBasicMaterial({
    map: createBeamTexture(),
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
    fog: false,
  });
  const beam = new PlaneGeometry(7, 13).rotateX(-Math.PI / 2).translate(0, 0.03, -8.4);

  const near = {
    paint: new Pool(model.paint, paint, MAX_DETAILED, true),
    glass: new Pool(model.glass, glass, MAX_DETAILED, true),
    trim: new Pool(model.trim, trim, MAX_DETAILED),
    wheels: new Pool(model.wheel, trim, MAX_DETAILED * WHEEL_PLACES.length),
    heads: new Pool(model.headlights, lens, MAX_DETAILED + MAX_MOVING),
    tails: new Pool(model.taillights, lens, MAX_DETAILED + MAX_MOVING),
  };
  const farParked = new Pool(distant, plain, parked, true);
  const farMoving = new Pool(distant, plain, MAX_MOVING, true);
  const beams = new Pool(beam, beamMaterial, MAX_MOVING);
  return { near, farParked, farMoving, beams, beamMaterial };
}

/** Every car of the city, parked and moving. Only the closest ones get the detailed model. */
export class CarFleet {
  readonly group = new Group();
  private readonly pools: ReturnType<typeof createPools>;
  private readonly parked: readonly ParkedCar[];
  private close: ParkedCar[] = [];
  /** Of the moving cars, by index. */
  private readonly motions: CarMotion[] = [];
  private updatedAt = 0;
  private readonly refreshedAt = new Vector3(Infinity, 0, 0);

  constructor(parked: WorldData['cars']) {
    this.pools = createPools(parked.length);
    this.parked = parked.map(({ at, rotY, tint }) => ({
      x: at[0],
      z: at[1],
      matrix: matrixAt(at[0], -ROAD_DEPTH, at[1], rotY, new Matrix4()),
      paint: PAINTS[tint % PAINTS.length]!,
    }));
    for (const pool of [...this.movingPools(), this.pools.farParked]) this.group.add(pool.mesh);
  }

  /** Call once per frame, after the camera has moved. */
  update(eye: Vector3, night: number): void {
    const { near, beams, beamMaterial } = this.pools;
    if (this.refreshedAt.distanceTo(eye) > REFRESH_DISTANCE) this.sortParked(eye);
    for (const pool of this.movingPools()) pool.clear();
    for (const { matrix, paint } of this.close) {
      this.addBody(matrix, paint);
      this.addWheels(matrix, 0, 0);
      near.heads.add(matrix, LENS.headOff);
      near.tails.add(matrix, LENS.tailOff);
    }
    const now = cityNow();
    const dt = Math.min(LONGEST_FRAME, Math.max(0, now - this.updatedAt) / 1000);
    this.updatedAt = now;
    for (let index = 0; index < carCount(); index += 1) {
      const pose = carAt(index, now, scratch.pose);
      if (!pose) continue;
      this.motions[index] = moveOn(this.motions[index] ?? standing(pose), pose, dt);
      this.addMoving(index, pose, eye, night);
    }
    for (const pool of this.movingPools()) pool.upload();
    beamMaterial.opacity = night * 0.55;
    beams.mesh.visible = night > BEAMS_FROM;
  }

  dispose(): void {
    for (const { mesh } of [...this.movingPools(), this.pools.farParked]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    this.pools.beamMaterial.map?.dispose();
  }

  private movingPools(): Pool[] {
    const { near, farMoving, beams } = this.pools;
    return [near.paint, near.glass, near.trim, near.wheels, near.heads, near.tails, farMoving, beams];
  }

  private sortParked(eye: Vector3): void {
    const { farParked } = this.pools;
    this.refreshedAt.copy(eye);
    this.close = [];
    farParked.clear();
    for (const car of this.parked) {
      const distance = Math.hypot(car.x - eye.x, car.z - eye.z);
      if (distance < RANGE.detailed) this.close.push(car);
      else if (distance < RANGE.visible) farParked.add(car.matrix, car.paint);
    }
    farParked.upload();
  }

  private addBody(matrix: Matrix4, paint: Color): void {
    const { near } = this.pools;
    near.paint.add(matrix, paint);
    near.glass.add(matrix, WHITE);
    near.trim.add(matrix, WHITE);
  }

  private addWheels(car: Matrix4, steer: number, spin: number): void {
    for (const { at, isFront } of WHEEL_PLACES) {
      const angles = scratch.angles.set(-spin, isFront ? steer : 0, 0, 'YXZ');
      this.pools.near.wheels.add(placeOnCar(car, angles, at, scratch.matrix), WHITE);
    }
  }

  private addMoving(index: number, { x, z, rotY, isBraking }: CarPose, eye: Vector3, night: number): void {
    const { near, farMoving, beams } = this.pools;
    const distance = Math.hypot(x - eye.x, z - eye.z);
    if (distance > RANGE.visible) return;
    const ground = matrixAt(x, -ROAD_DEPTH, z, rotY, scratch.ground);
    const { steer, spin, lean } = this.motions[index]!;
    // The body tilts on its springs; the wheels and the light on the road stay flat.
    const matrix = placeOnCar(
      ground,
      scratch.angles.set(0, 0, lean),
      [Math.sin(lean) * LEAN_HEIGHT, 0, 0],
      scratch.body,
    );
    // 7 and 11 share no factor, so the whole palette is used.
    const paint = PAINTS[(index * 7) % PAINTS.length]!;
    if (distance < RANGE.detailed) {
      this.addBody(matrix, paint);
      this.addWheels(ground, steer, spin);
    } else farMoving.add(matrix, paint);
    near.heads.add(matrix, scratch.color.setRGB(1, 0.92, 0.78).multiplyScalar(0.6 + night * 9));
    near.tails.add(matrix, isBraking ? LENS.brake : scratch.color.copy(LENS.tailOff).lerp(LENS.brake, night * 0.55));
    if (night > BEAMS_FROM) beams.add(ground, WHITE);
  }
}
