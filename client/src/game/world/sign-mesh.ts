import { SIGN_BLADE, type HouseNumber, type WorldData } from '@deliveras/shared';
import { Matrix4, type BufferGeometry } from 'three';
import { QuadMesh } from './quad-mesh.ts';
import { createAtlas, drawPanel, drawStreetSign, type Atlas } from './textures.ts';

export const POST_HEIGHT = 4.7;
/** The two faces of a blade are this far from its middle, clear of the post. */
const FACE_OFFSET = 0.07;

export interface SignMesh {
  geometry: BufferGeometry;
  atlas: Atlas;
}

export interface StreetSigns extends SignMesh {
  posts: Matrix4[];
}

/** The street name posts. The world builder has already found room for them between the houses. */
export function buildStreetSigns({ streets, streetSigns }: Pick<WorldData, 'streets' | 'streetSigns'>): StreetSigns {
  const names = new Map(streets.map((street) => [street.sign, street.latin]));
  const atlas = createAtlas(
    [...names].map(([sign, latin]) => ({ key: sign, draw: drawStreetSign(sign, latin) })),
    512,
    136,
    4,
  );
  const mesh = new QuadMesh();
  const posts: Matrix4[] = [];

  for (const { at, top, scale, blades } of streetSigns) {
    posts.push(new Matrix4().makeScale(1, top / POST_HEIGHT, 1).setPosition(at[0], top / 2, at[1]));
    for (const [index, blade] of blades.entries()) {
      const uv = atlas.uv(streets[blade.street]!.sign);
      const y = top - (SIGN_BLADE.height / 2 + index * SIGN_BLADE.step) * scale;
      for (const side of [blade.rotY, blade.rotY + Math.PI]) {
        const [ox, oz] = [Math.sin(side) * FACE_OFFSET, Math.cos(side) * FACE_OFFSET];
        mesh.sign(blade.at[0] + ox, y, blade.at[1] + oz, side, SIGN_BLADE.width * scale, SIGN_BLADE.height * scale, uv);
      }
    }
  }
  return { geometry: mesh.build(), atlas, posts };
}

/** The little blue plate with the number, next to every door. */
export function buildHouseNumbers(houseNumbers: readonly HouseNumber[]): SignMesh {
  const distinct = [...new Set(houseNumbers.map(({ number }) => number))];
  const atlas = createAtlas(
    distinct.map((number) => ({ key: String(number), draw: drawPanel(String(number), '#0d3f8c') })),
    96,
    64,
    16,
  );
  const mesh = new QuadMesh();
  for (const { at, rotY, number } of houseNumbers) {
    mesh.sign(
      at[0] + Math.sin(rotY) * 0.06,
      2.7,
      at[1] + Math.cos(rotY) * 0.06,
      rotY,
      1.05,
      0.7,
      atlas.uv(String(number)),
    );
  }
  return { geometry: mesh.build(), atlas };
}
