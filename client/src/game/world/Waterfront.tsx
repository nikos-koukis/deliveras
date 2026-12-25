import { grow, type WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import type { MeshStandardMaterial } from 'three';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { Instances } from './Instances.tsx';
import { ModelBuilder } from './model-builder.ts';
import { buildRailway } from './railway.ts';
import type { RoadField } from './road-field.ts';
import { buildQuayWalls, placeBollards, shoreEdges } from './shore.ts';
import { toMaterial, type Surfaces } from './surfaces.ts';

/** Far enough for the breakwater to be seen from the quay. */
const VIEW = 900;

const createBollard = (): ReturnType<ModelBuilder['build']> =>
  new ModelBuilder({ smooth: true })
    .cylinder(0.17, 0.21, 0.5, 14, { at: [0, 0.25, 0], color: '#22272b' })
    .cylinder(0.29, 0.22, 0.17, 14, { at: [0, 0.57, 0], color: '#c9a227' })
    .cylinder(0.34, 0.34, 0.06, 14, { at: [0, 0.03, 0], color: '#22272b' })
    .build();

/** Quay walls, bollards and the railway behind them. */
export function Waterfront({
  world,
  field,
  surfaces,
  vertexColored,
}: {
  world: WorldData;
  field: RoadField;
  surfaces: Surfaces;
  vertexColored: MeshStandardMaterial;
}): JSX.Element {
  const { walls, bollard, bollards, railway, stone } = useMemo(
    () => ({
      walls: buildQuayWalls(shoreEdges(world.land, grow(world.bounds, VIEW))),
      bollard: createBollard(),
      bollards: placeBollards(shoreEdges(world.land, grow(world.bounds, 40))),
      railway: buildRailway(world.rails, field),
      stone: toCityMaterial(toMaterial(surfaces.concrete, { vertexColors: true })),
    }),
    [world, field, surfaces],
  );
  return (
    <group>
      <mesh geometry={walls} material={stone} receiveShadow />
      <Instances geometry={bollard} material={vertexColored} matrices={bollards} castShadow />
      <mesh geometry={railway} material={vertexColored} receiveShadow />
    </group>
  );
}
