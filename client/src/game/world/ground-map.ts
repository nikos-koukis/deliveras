import { GreenKind, grow, type Point, type WorldData } from '@deliveras/shared';
import { CanvasTexture, NoColorSpace, Vector4 } from 'three';
import { FIELD_MARGIN } from './road-field.ts';

/** Metres per pixel. */
const TEXEL = 0.7;
const PAVED = '#000';
const LAWN = '#f00';
const WILD = '#0f0';
/** Pavements are at least this wide beside a road, and houses have paving this far round them. */
const BESIDE_ROADS = { city: 5, park: 1.9 } as const;
const AROUND_HOUSES = { city: 6, park: 0.8 } as const;
const TRAIL_WIDTH = 2.2;
const TRACK_WIDTH = 2.7;
const AROUND_CHURCH = 9;

export interface GroundMap {
  texture: CanvasTexture;
  /** minX, minZ, 1/width, 1/depth. */
  area: Vector4;
}

/**
 * What covers the ground, painted from above: red is lawn, green is earth and weeds, black is
 * paving. Whatever nobody paved or planted is an empty lot.
 */
export function createGroundMap(world: WorldData): GroundMap {
  const { minX, maxX, minZ, maxZ } = grow(world.bounds, FIELD_MARGIN);
  const [width, depth] = [maxX - minX, maxZ - minZ];
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width / TEXEL);
  canvas.height = Math.round(depth / TEXEL);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  context.fillStyle = WILD;
  context.fillRect(0, 0, canvas.width, canvas.height);
  // From here on the canvas is measured in metres.
  const [scaleX, scaleZ] = [canvas.width / width, canvas.height / depth];
  context.setTransform(scaleX, 0, 0, scaleZ, -minX * scaleX, -minZ * scaleZ);
  context.lineJoin = 'round';
  context.lineCap = 'round';

  const trace = (points: readonly Point[], isClosed: boolean): void => {
    context.beginPath();
    for (const [x, z] of points) context.lineTo(x, z);
    if (isClosed) context.closePath();
  };
  const line = (points: readonly Point[], lineWidth: number, color: string): void => {
    trace(points, false);
    context.strokeStyle = color;
    context.lineWidth = lineWidth;
    context.stroke();
  };
  /** A filled outline with `apron` metres of the same all round. */
  const area = (ring: readonly Point[], color: string, apron = 0): void => {
    trace(ring, true);
    context.fillStyle = color;
    context.fill();
    if (apron === 0) return;
    context.strokeStyle = color;
    context.lineWidth = apron * 2;
    context.stroke();
  };
  const pave = (margins: 'city' | 'park'): void => {
    for (const { paths, width: road } of [...world.streets, ...world.byways]) {
      for (const path of paths) line(path, road + BESIDE_ROADS[margins] * 2, PAVED);
    }
    for (const { footprint } of world.buildings) area(footprint, PAVED, AROUND_HOUSES[margins]);
    for (const yard of world.yards) area(yard, PAVED, AROUND_HOUSES[margins]);
  };

  pave('city');
  for (const { kind, at, size } of world.landmarks) {
    if (kind !== 'church' || !size) continue;
    line([at, at], Math.max(...size) + AROUND_CHURCH * 2, PAVED);
  }
  for (const { kind, outline } of world.greens) area(outline, kind === GreenKind.Lawn ? LAWN : WILD);
  for (const { outline, isPark } of world.squares) if (!isPark) area(outline, PAVED);
  for (const rail of world.rails) line(rail, TRACK_WIDTH, WILD);
  for (const trail of world.trails) line(trail, TRAIL_WIDTH, PAVED);
  pave('park');

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  // Row 0 of the canvas is the sea side, which is also v = 0 in the shader.
  texture.flipY = false;
  return { texture, area: new Vector4(minX, minZ, 1 / width, 1 / depth) };
}
