import { Side, type Bounds, type WorldData } from '@deliveras/shared';
import { CanvasTexture, NoColorSpace, Vector4 } from 'three';

const SIZE = 2048;
const MARGIN = 90;
const LAMP_REACH = 19;
/** How far the arm holds the lamp over the road. */
export const LAMP_ARM = 1.7;
/** Mostly warm LED, with some of the old sodium lamps left. */
const LAMP_TINTS = ['255 214 160', '255 206 148', '255 164 84'] as const;
const SHOP_SPILL = { reach: 5.5, spacing: 7, tint: '255 226 190' } as const;

export interface LampMap {
  texture: CanvasTexture;
  /** minX, minZ, 1/width, 1/depth. */
  area: Vector4;
}

/** Paints the light of every street lamp and shop window as seen from above. */
export function createLampMap({
  bounds,
  lamps,
  buildings,
}: Pick<WorldData, 'bounds' | 'lamps' | 'buildings'>): LampMap {
  const { minX, minZ, width, depth } = areaOf(bounds);
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('2D canvas is not available');
  context.fillStyle = 'black';
  context.fillRect(0, 0, SIZE, SIZE);
  // From here on the canvas is measured in metres.
  context.setTransform(SIZE / width, 0, 0, SIZE / depth, (-minX * SIZE) / width, (-minZ * SIZE) / depth);
  context.globalCompositeOperation = 'lighter';

  const glow = (x: number, z: number, reach: number, tint: string, strength: number): void => {
    const gradient = context.createRadialGradient(x, z, 0, x, z, reach);
    for (const [stop, share] of [
      [0, 1],
      [0.2, 0.86],
      [0.45, 0.5],
      [0.7, 0.2],
      [1, 0],
    ] as const) {
      gradient.addColorStop(stop, `rgb(${tint} / ${strength * share})`);
    }
    context.fillStyle = gradient;
    context.fillRect(x - reach, z - reach, reach * 2, reach * 2);
  };
  for (const [index, { at, rotY }] of lamps.entries()) {
    const tint = LAMP_TINTS[index % 7 === 0 ? 2 : index % 2]!;
    glow(at[0] + Math.sin(rotY) * LAMP_ARM, at[1] + Math.cos(rotY) * LAMP_ARM, LAMP_REACH, tint, 0.46);
  }
  for (const { footprint, sides } of buildings) {
    for (const [index, a] of footprint.entries()) {
      if (sides[index] !== Side.Front) continue;
      const b = footprint[(index + 1) % footprint.length]!;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < 3) continue;
      const [nx, nz] = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length];
      const count = Math.max(1, Math.round(length / SHOP_SPILL.spacing));
      for (let step = 0; step < count; step += 1) {
        const share = (step + 0.5) / count;
        const x = a[0] + (b[0] - a[0]) * share + nx * 1.2;
        const z = a[1] + (b[1] - a[1]) * share + nz * 1.2;
        glow(x, z, SHOP_SPILL.reach, SHOP_SPILL.tint, 0.16);
      }
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = NoColorSpace;
  // Row 0 of the canvas is the sea side, which is also v = 0 in the shader.
  texture.flipY = false;
  return { texture, area: new Vector4(minX, minZ, 1 / width, 1 / depth) };
}

function areaOf(bounds: Bounds): { minX: number; minZ: number; width: number; depth: number } {
  return {
    minX: bounds.minX - MARGIN,
    minZ: bounds.minZ - MARGIN,
    width: bounds.maxX - bounds.minX + MARGIN * 2,
    depth: bounds.maxZ - bounds.minZ + MARGIN * 2,
  };
}
