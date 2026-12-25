import type { WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { MeshStandardMaterial, PlaneGeometry } from 'three';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { createBridge, createMountains } from './backdrop.ts';
import { ripples, throughHaze } from './far-materials.ts';
import { StreetFurniture } from './StreetFurniture.tsx';
import type { Surfaces } from './surfaces.ts';
import { Trees } from './Trees.tsx';

const SEA_LEVEL = -1.5;
/** The water runs on under the land, which hides it: the coast bends far to the south in the west. */
const SEA_INLAND = 1_200;
const SEA_DEPTH = 6_000;
const MOUNTAIN_COLOR = /* glsl */ `
  {
    float steep = 1.0 - normalize(vCityNormal).y;
    float patches = cityNoise(vCityPosition.xz * 0.004) * 0.7 + cityNoise(vCityPosition.xz * 0.016) * 0.3;
    diffuseColor.rgb = mix(vec3(0.1, 0.13, 0.07), vec3(0.3, 0.27, 0.23), smoothstep(0.3, 0.8, steep + patches * 0.4));
  }
`;

/** Trees, street furniture, the sea and the mountains. */
export function Scenery({
  world,
  surfaces,
  vertexColored,
}: {
  world: WorldData;
  surfaces: Surfaces;
  vertexColored: MeshStandardMaterial;
}): JSX.Element {
  const { minZ, maxZ } = world.bounds;
  const materials = useMemo(
    () => ({
      sea: toCityMaterial(new MeshStandardMaterial({ color: '#123c4c', roughness: 0.12 }), {
        key: 'sea',
        normal: ripples(0.42, 0.3, 1_800),
      }),
      bridge: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, fog: false }), {
        key: 'bridge',
        ...throughHaze(0.62),
      }),
      mountains: toCityMaterial(new MeshStandardMaterial({ roughness: 1, fog: false }), {
        key: 'mountains',
        color: MOUNTAIN_COLOR,
        ...throughHaze(0.5),
      }),
      hills: toCityMaterial(new MeshStandardMaterial({ roughness: 1, fog: false }), {
        key: 'hills',
        color: MOUNTAIN_COLOR,
        ...throughHaze(0.36),
      }),
    }),
    [],
  );
  const backdrop = useMemo(
    () => ({
      bridge: createBridge(),
      across: createMountains(6_400, 1_300, 620, 3.1),
      behind: createMountains(5_600, 1_300, 700, 9.4),
      sea: new PlaneGeometry(9_000, SEA_DEPTH),
    }),
    [],
  );
  return (
    <group>
      <Trees trees={world.trees} surfaces={surfaces} vertexColored={vertexColored} />
      <StreetFurniture world={world} />
      <mesh
        geometry={backdrop.bridge}
        material={materials.bridge}
        position={[2_300, 0, minZ - 1_500]}
        rotation-y={-0.5}
      />
      <mesh geometry={backdrop.across} material={materials.mountains} position={[0, 0, minZ - 2_300]} />
      <mesh
        geometry={backdrop.behind}
        material={materials.hills}
        position={[0, 0, maxZ + 1_500]}
        rotation-y={Math.PI}
      />
      <mesh
        geometry={backdrop.sea}
        material={materials.sea}
        rotation-x={-Math.PI / 2}
        position={[0, SEA_LEVEL, maxZ + SEA_INLAND - SEA_DEPTH / 2]}
      />
    </group>
  );
}
