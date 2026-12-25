import { SIGN_BLADE, type WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { DoubleSide, Vector2 } from 'three';
import { el } from '../../i18n/el.ts';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { CASTS_SHADOW, DETAIL_REACH, createDetailGeometries, createDetailMaterials } from './building-details.ts';
import { buildCityMesh, DETAILS } from './city-mesh.ts';
import { createFacadeMaterial, SIGN_GRID } from './facade-material.ts';
import { Instances } from './Instances.tsx';
import { toMaterial, type Surfaces } from './surfaces.ts';
import { Outskirts } from './Outskirts.tsx';
import { createAtlas, drawPanel } from './textures.ts';

const BOARD_COLORS: ReadonlyArray<readonly [background: string, text: string]> = [
  ['#1c2a3a', '#f3efe4'],
  ['#efe9dc', '#7a1f1a'],
  ['#7a1f1a', '#f6ecd8'],
  ['#0f4a3c', '#f2ead2'],
  ['#e9e4d6', '#1d3557'],
  ['#2b2b2b', '#e8b64c'],
  ['#24508f', '#ffffff'],
  ['#d8c08a', '#2b1d12'],
];

/** Half the width of a traffic sign, metres. */
const TRAFFIC_SIGN_REACH = 0.45;

export function Buildings({ world, surfaces }: { world: WorldData; surfaces: Surfaces }): JSX.Element {
  const chunks = useMemo(() => {
    const plates = world.streetSigns.flatMap(({ blades, scale }) =>
      blades.map(({ at }) => ({ at, reach: (SIGN_BLADE.width * scale) / 2 })),
    );
    const signs = [...plates, ...world.trafficSigns.map(({ at }) => ({ at, reach: TRAFFIC_SIGN_REACH }))];
    return buildCityMesh(world.buildings, { signs });
  }, [world]);
  const materials = useMemo(() => {
    const signs = createAtlas(
      el.shopSigns.map((name, index) => {
        const [background, text] = BOARD_COLORS[(index * 5) % BOARD_COLORS.length]!;
        return { key: name, draw: drawPanel(name, background, text) };
      }),
      512,
      104,
      SIGN_GRID.columns,
    );
    const { plaster } = surfaces;
    // The facade shader works in its own metres.
    for (const texture of [plaster.color, plaster.normal]) texture.repeat.setScalar(1);
    return {
      walls: createFacadeMaterial(plaster.color, plaster.normal, signs.texture),
      roofs: toCityMaterial(toMaterial(surfaces.concrete), {
        key: 'roof',
        color: /* glsl */ `diffuseColor.rgb = (diffuseColor.rgb * 1.3 + vec3(0.2, 0.19, 0.17)) * (0.7 + 0.5 * cityNoise(vCityPosition.xz * 0.35));`,
      }),
      tiles: toCityMaterial(
        toMaterial(surfaces['roof-tiles'], { side: DoubleSide, normalScale: new Vector2(1.4, 1.4) }),
      ),
      details: createDetailMaterials(),
    };
  }, [surfaces]);
  const geometries = useMemo(() => createDetailGeometries(), []);

  return (
    <group>
      <Outskirts world={world} surfaces={surfaces} {...materials} />
      {chunks.map(({ id, walls, roofs, tiles, details }) => (
        <group key={id}>
          <mesh geometry={walls} material={materials.walls} castShadow receiveShadow />
          {roofs && <mesh geometry={roofs} material={materials.roofs} castShadow receiveShadow />}
          {tiles && <mesh geometry={tiles} material={materials.tiles} castShadow receiveShadow />}
          {DETAILS.map((detail) => (
            <Instances
              key={detail}
              geometry={geometries[detail]}
              material={materials.details[detail]}
              matrices={details[detail].matrices}
              colors={details[detail].colors}
              castShadow={CASTS_SHADOW.has(detail)}
              reach={DETAIL_REACH[detail]}
            />
          ))}
        </group>
      ))}
    </group>
  );
}
