import type { TrafficSign } from '@deliveras/shared';
import { Matrix4 } from 'three';
import { QuadMesh } from './quad-mesh.ts';
import { drawPlateBack, PlateShape, ROAD_SIGNS } from './road-sign-art.ts';
import type { StreetSigns } from './sign-mesh.ts';
import { createAtlas } from './textures.ts';

/** The highest plate ends here; the next one hangs below it. Metres. */
const TOP = 3.15;
const GAP = 0.06;
/** The plate sits in front of the pole, its back just behind it. */
const [FRONT, BACK] = [0.075, 0.06];
const backOf = (shape: PlateShape): string => `back-${shape}`;

/** Every traffic sign of the city in one mesh, and where the poles go. */
export function buildTrafficSigns(signs: readonly TrafficSign[]): StreetSigns {
  const atlas = createAtlas(
    [
      ...Object.entries(ROAD_SIGNS).map(([key, { draw }]) => ({ key, draw })),
      ...Object.values(PlateShape).map((shape) => ({ key: backOf(shape), draw: drawPlateBack(shape) })),
    ],
    256,
    256,
    4,
  );
  const mesh = new QuadMesh();
  for (const { at, rotY, kinds } of signs) {
    const [dx, dz] = [Math.sin(rotY), Math.cos(rotY)];
    let top = TOP;
    for (const kind of kinds) {
      const { shape, size } = ROAD_SIGNS[kind];
      const y = top - size / 2;
      mesh.sign(at[0] + dx * FRONT, y, at[1] + dz * FRONT, rotY, size, size, atlas.uv(kind));
      mesh.sign(at[0] + dx * BACK, y, at[1] + dz * BACK, rotY + Math.PI, size, size, atlas.uv(backOf(shape)));
      top -= size + GAP;
    }
  }
  return {
    geometry: mesh.build(),
    atlas,
    posts: signs.map(({ at }) => new Matrix4().makeTranslation(at[0], TOP / 2, at[1])),
  };
}

export const TRAFFIC_POST_HEIGHT = TOP;
