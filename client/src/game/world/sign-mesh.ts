import { SIGN_BLADE, type HouseNumber, type NumberRange, type WorldData } from '@deliveras/shared';
import { Matrix4, type BufferGeometry } from 'three';
import { QuadMesh } from './quad-mesh.ts';
import { createAtlas, drawHouseNumber, drawNumberRange, drawStreetSign, type Atlas } from './textures.ts';

export const POST_HEIGHT = 4.7;
/** The two faces of a blade are this far from its middle, clear of the post. */
const FACE_OFFSET = 0.07;
/** House numbers in the lower corners of a street sign, just in front of it. Shares of its width and height. */
const RANGE = { width: 0.322, height: 0.29, across: 0.301, down: 0.262, offset: 0.012 } as const;
/**
 * Two plates in a wedge that sticks out of the wall, so that a number can be read by riders from both sides and not
 * only from across the street. They hang over the shop windows and under the balconies. Metres.
 */
const HOUSE_PLATE = { width: 1, height: 0.68, y: 3.35 } as const;

export interface SignMesh {
  geometry: BufferGeometry;
  atlas: Atlas;
}

export interface PostedSigns extends SignMesh {
  posts: Matrix4[];
}

export interface StreetSigns extends PostedSigns {
  /** The house numbers on the signs. */
  ranges: SignMesh;
}

const rangeKey = ([from, to]: NumberRange, isToTheLeft: boolean): string =>
  `${isToTheLeft ? '<' : '>'}${from === to ? from : `${from}-${to}`}`;

/** The street name posts. The world builder has already found room for them between the houses. */
export function buildStreetSigns({ streets, streetSigns }: Pick<WorldData, 'streets' | 'streetSigns'>): StreetSigns {
  const names = new Map(streets.map((street) => [street.sign, street.latin]));
  const atlas = createAtlas(
    [...names].map(([sign, latin]) => ({ key: sign, draw: drawStreetSign(sign, latin) })),
    512,
    136,
    4,
  );
  const ranges = streetSigns.flatMap(({ blades }) => blades.flatMap(({ left, right }) => [left, right]));
  const rangeKeys = ranges.flatMap((range) => (range ? [rangeKey(range, true), rangeKey(range, false)] : []));
  const rangeAtlas = createAtlas(
    [...new Set(rangeKeys)].map((key) => ({ key, draw: drawNumberRange(key.slice(1), key.startsWith('<')) })),
    150,
    36,
    13,
  );
  const mesh = new QuadMesh();
  const rangeMesh = new QuadMesh();
  const posts: Matrix4[] = [];

  for (const { at, top, scale, blades } of streetSigns) {
    posts.push(new Matrix4().makeScale(1, top / POST_HEIGHT, 1).setPosition(at[0], top / 2, at[1]));
    for (const [index, blade] of blades.entries()) {
      const uv = atlas.uv(streets[blade.street]!.sign);
      const y = top - (SIGN_BLADE.height / 2 + index * SIGN_BLADE.step) * scale;
      const [width, height] = [SIGN_BLADE.width * scale, SIGN_BLADE.height * scale];
      const faces = [
        { side: blade.rotY, left: blade.left, right: blade.right },
        // Left and right change places for those who see the back.
        { side: blade.rotY + Math.PI, left: blade.right, right: blade.left },
      ];
      for (const { side, left, right } of faces) {
        const [nx, nz] = [Math.sin(side), Math.cos(side)];
        mesh.sign(blade.at[0] + nx * FACE_OFFSET, y, blade.at[1] + nz * FACE_OFFSET, side, width, height, uv);
        for (const [range, across] of [
          [left, -RANGE.across],
          [right, RANGE.across],
        ] as const) {
          if (!range) continue;
          const [along, out] = [across * width, FACE_OFFSET + RANGE.offset];
          rangeMesh.sign(
            blade.at[0] + nx * out + nz * along,
            y - RANGE.down * height,
            blade.at[1] + nz * out - nx * along,
            side,
            RANGE.width * width,
            RANGE.height * height,
            rangeAtlas.uv(rangeKey(range, across < 0)),
          );
        }
      }
    }
  }
  return { geometry: mesh.build(), atlas, posts, ranges: { geometry: rangeMesh.build(), atlas: rangeAtlas } };
}

/** The blue plates with the numbers of the houses. */
export function buildHouseNumbers(houseNumbers: readonly HouseNumber[]): SignMesh {
  const distinct = [...new Set(houseNumbers.map(({ number }) => number))];
  const atlas = createAtlas(
    distinct.map((number) => ({ key: String(number), draw: drawHouseNumber(String(number)) })),
    100,
    68,
    16,
  );
  const mesh = new QuadMesh();
  const { width, height, y } = HOUSE_PLATE;
  /** From the wall to the middle of a plate, both outwards and sideways. */
  const reach = (width / 2) * Math.SQRT1_2;
  for (const { at, rotY, number } of houseNumbers) {
    const [nx, nz] = [Math.sin(rotY), Math.cos(rotY)];
    for (const way of [1, -1]) {
      mesh.sign(
        at[0] + (nx + nz * way) * reach,
        y,
        at[1] + (nz - nx * way) * reach,
        rotY + (way * Math.PI) / 4,
        width,
        height,
        atlas.uv(String(number)),
      );
    }
  }
  return { geometry: mesh.build(), atlas };
}
