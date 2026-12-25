import { ShopType, type PoiAnchor } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { Matrix4, type MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { el } from '../../i18n/el.ts';
import { toSign } from '../../i18n/to-sign.ts';
import { createSignMaterial } from '../atmosphere/city-material.ts';
import { Instances } from './Instances.tsx';
import { ModelBuilder } from './model-builder.ts';
import { QuadMesh } from './quad-mesh.ts';
import { createAtlas, drawPanel } from './textures.ts';
import type { City } from './world-data.ts';

const SHOP_COLORS: Readonly<Record<ShopType, string>> = {
  [ShopType.Souvlaki]: '#b8321f',
  [ShopType.Coffee]: '#5b3a24',
  [ShopType.Pizza]: '#1f7a45',
  [ShopType.Crepe]: '#c2417c',
};
/** The neighbour a clue mentions trades this far from the door, along the facade. */
const CUE_OFFSET = 6;
/** Projecting boards sit under the first-floor balconies, which would otherwise hide the text. */
const FLAG = { width: 2.4, height: 0.78, y: 3.3, out: 1.3 } as const;

/** Point `out` metres from the wall and `along` metres to the side of a doorway. */
function besideDoor({ door, rotY }: PoiAnchor, along: number, out: number): [number, number] {
  const [nx, nz] = [Math.sin(rotY), Math.cos(rotY)];
  return [door[0] + nx * out + nz * along, door[1] + nz * out - nx * along];
}

/** Shop signs, house entrances and the neighbouring shops that text clues refer to. */
export function Storefronts({ city, vertexColored }: { city: City; vertexColored: MeshStandardMaterial }): JSX.Element {
  const { boards, boardMaterial, counter, awning, awnings, awningColors, entrance, entrances } = useMemo(() => {
    const { shops, houses, world } = city;
    const cues = [...shops, ...houses].flatMap((poi) =>
      poi.cue ? [{ ...poi.cue, anchor: world.anchors[poi.id]! }] : [],
    );
    const cueKinds = new Map(cues.map((cue) => [cue.sign, cue.color]));
    const atlas = createAtlas(
      [
        ...shops.map((shop) => ({ key: shop.id, draw: drawPanel(shop.name, SHOP_COLORS[shop.type]) })),
        ...Object.values(ShopType).map((type) => ({
          key: type,
          draw: drawPanel(toSign(el.shopTypes[type]), '#fff7e3', SHOP_COLORS[type]),
        })),
        ...[...cueKinds].map(([sign, color]) => ({ key: sign, draw: drawPanel(sign, color) })),
      ],
      512,
      96,
      4,
    );
    const mesh = new QuadMesh();
    /** A board flat on the wall, plus a projecting one that riders see from down the street. */
    const addSign = (anchor: PoiAnchor, along: number, width: number, wallKey: string, flagKey: string): void => {
      const [x, z] = besideDoor(anchor, along, 0.12);
      const height = (width * 96) / 512;
      mesh.sign(x, 3.45, z, anchor.rotY, width, height, atlas.uv(wallKey));
      const [fx, fz] = besideDoor(anchor, along + width / 2, FLAG.out);
      for (const side of [Math.PI / 2, -Math.PI / 2]) {
        mesh.sign(
          fx + Math.sin(anchor.rotY + side) * 0.04,
          FLAG.y,
          fz + Math.cos(anchor.rotY + side) * 0.04,
          anchor.rotY + side,
          FLAG.width,
          FLAG.height,
          atlas.uv(flagKey),
        );
      }
    };
    for (const shop of shops) addSign(world.anchors[shop.id]!, 0, 6.4, shop.id, shop.type);
    for (const { anchor, sign } of cues) addSign(anchor, CUE_OFFSET, 4.6, sign, sign);

    const place = ({ door, rotY }: PoiAnchor): Matrix4 =>
      new Matrix4().compose(
        new Vector3(door[0], 0, door[1]),
        new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), rotY),
        new Vector3(1, 1, 1),
      );
    return {
      boards: mesh.build(),
      boardMaterial: createSignMaterial(atlas.texture, 1.1),
      // What you see behind the counter: a dark kitchen, price lists and a stainless shelf.
      counter: new ModelBuilder()
        .box([5.7, 1.7, 0.1], { at: [0, 1.85, 0.06], color: '#2b221c' })
        .box([1.25, 0.62, 0.04], { at: [-1.9, 2.25, 0.13], color: '#d9cdb2' })
        .box([1.25, 0.62, 0.04], { at: [-0.45, 2.25, 0.13], color: '#d9cdb2' })
        .box([1.25, 0.62, 0.04], { at: [1, 2.25, 0.13], color: '#8a5a34' })
        .box([5.5, 0.05, 0.3], { at: [0, 1.62, 0.2], color: '#b9bdbd' })
        .box([5.8, 0.06, 0.6], { at: [0, 1.07, 0.36], color: '#c4c0b6' })
        .box([0.5, 0.42, 0.34], { at: [2.2, 1.31, 0.32], color: '#9fa5a6' })
        .box([0.8, 0.3, 0.34], { at: [-2.1, 1.25, 0.34], color: '#a8b4b8' })
        .build(),
      awning: new ModelBuilder()
        .box([6.2, 0.07, 1.9], { at: [0, 2.72, 0.95], color: '#ffffff', rotation: [0.28, 0, 0] })
        .box([5.8, 1.05, 0.5], { at: [0, 0.52, 0.35], color: '#f3ead8' })
        .build(),
      awnings: shops.map((shop) => place(world.anchors[shop.id]!)),
      awningColors: shops.map((shop) => SHOP_COLORS[shop.type]),
      // Marble frame, wooden door, doorbell panel.
      entrance: new ModelBuilder()
        .box([2.3, 3, 0.16], { at: [0, 1.5, 0.05], color: '#efe9dc' })
        .box([1.6, 2.6, 0.12], { at: [0, 1.3, 0.12], color: '#6b4329' })
        .box([0.5, 1.5, 0.04], { at: [-0.36, 1.6, 0.19], color: '#a9c0ca' })
        .box([0.5, 1.5, 0.04], { at: [0.36, 1.6, 0.19], color: '#a9c0ca' })
        .box([0.26, 0.5, 0.06], { at: [1.42, 1.5, 0.06], color: '#c9a44a' })
        .box([2.6, 0.16, 0.9], { at: [0, 0.08, 0.4], color: '#dcd5c6' })
        .build(),
      entrances: houses.map((house) => place(world.anchors[house.id]!)),
    };
  }, [city]);

  return (
    <group>
      <mesh geometry={boards} material={boardMaterial} />
      <Instances geometry={counter} material={vertexColored} matrices={awnings} />
      <Instances geometry={awning} material={vertexColored} matrices={awnings} colors={awningColors} castShadow />
      <Instances geometry={entrance} material={vertexColored} matrices={entrances} />
    </group>
  );
}
