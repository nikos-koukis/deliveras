import type { WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { CylinderGeometry, MeshStandardMaterial } from 'three';
import { createSignMaterial, toCityMaterial } from '../atmosphere/city-material.ts';
import { ScatteredInstances } from './Instances.tsx';
import { buildHouseNumbers, buildStreetSigns, POST_HEIGHT } from './sign-mesh.ts';
import { buildTrafficSigns, TRAFFIC_POST_HEIGHT } from './traffic-sign-mesh.ts';

/** The posts are too thin to be seen further away than this. Metres. */
const POST_REACH = 200;

/** Street names, house numbers (the only navigation riders get) and traffic signs. */
export function Signs({ world }: { world: WorldData }): JSX.Element {
  const { streetSigns, numbers, post, postMaterial, bladeMaterial, rangeMaterial, numberMaterial, traffic } =
    useMemo(() => {
      const signs = buildStreetSigns(world);
      const plates = buildHouseNumbers(world.houseNumbers);
      const trafficSigns = buildTrafficSigns(world.trafficSigns);
      return {
        streetSigns: signs,
        numbers: plates,
        post: new CylinderGeometry(0.07, 0.07, POST_HEIGHT, 12),
        postMaterial: toCityMaterial(new MeshStandardMaterial({ color: '#7d8488', roughness: 0.45, metalness: 0.5 })),
        // Lit a little at night: without a map the signs are all a rider has.
        bladeMaterial: createSignMaterial(signs.atlas.texture, 0.4),
        rangeMaterial: createSignMaterial(signs.ranges.atlas.texture, 0.4),
        numberMaterial: createSignMaterial(plates.atlas.texture, 0.4),
        traffic: {
          ...trafficSigns,
          post: new CylinderGeometry(0.035, 0.035, TRAFFIC_POST_HEIGHT, 8),
          material: createSignMaterial(trafficSigns.atlas.texture, 0.3, true),
        },
      };
    }, [world]);

  return (
    <group>
      <mesh geometry={streetSigns.geometry} material={bladeMaterial} />
      <mesh geometry={streetSigns.ranges.geometry} material={rangeMaterial} />
      <ScatteredInstances geometry={post} material={postMaterial} matrices={streetSigns.posts} reach={POST_REACH} />
      <mesh geometry={numbers.geometry} material={numberMaterial} />
      <mesh geometry={traffic.geometry} material={traffic.material} />
      <ScatteredInstances geometry={traffic.post} material={postMaterial} matrices={traffic.posts} reach={POST_REACH} />
    </group>
  );
}
