import { TreeKind, type WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { Matrix4, Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { createLeafMaterials, createTreeModel, leafTint } from './foliage.ts';
import { ScatteredInstances } from './Instances.tsx';
import { toMaterial, type Surfaces } from './surfaces.ts';

const UP = new Vector3(0, 1, 0);
const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

export function Trees({
  trees,
  surfaces,
  vertexColored,
}: {
  trees: WorldData['trees'];
  surfaces: Surfaces;
  vertexColored: MeshStandardMaterial;
}): JSX.Element {
  const kinds = useMemo(
    () =>
      Object.values(TreeKind).map((kind) => {
        const own = trees.filter((tree) => tree.kind === kind);
        return {
          kind,
          model: createTreeModel(kind),
          matrices: own.map(({ at, scale }) =>
            new Matrix4().compose(
              new Vector3(at[0], 0, at[1]),
              new Quaternion().setFromAxisAngle(UP, at[0] * 7 + at[1]),
              new Vector3(scale, scale * (0.92 + 0.16 * Math.abs(Math.sin(at[0]))), scale),
            ),
          ),
          tints: own.map(({ at }) => leafTint(Math.abs(Math.sin(at[0] * 3.1 + at[1])))),
        };
      }),
    [trees],
  );
  const materials = useMemo(() => {
    const bark = toCityMaterial(toMaterial(surfaces.bark, { roughness: 0.95 }));
    return {
      leaves: createLeafMaterials(prefersReducedMotion.matches),
      wood: {
        [TreeKind.Orange]: bark,
        [TreeKind.Pine]: bark,
        [TreeKind.Palm]: toCityMaterial(toMaterial(surfaces['palm-bark'], { roughness: 0.95 })),
      },
    };
  }, [surfaces]);

  return (
    <group>
      {kinds.map(({ kind, model, matrices, tints }) => (
        <group key={kind}>
          <ScatteredInstances
            geometry={model.leaves}
            material={materials.leaves[kind]}
            matrices={matrices}
            colors={tints}
            castShadow
          />
          <ScatteredInstances geometry={model.wood} material={materials.wood[kind]} matrices={matrices} castShadow />
          {model.fruit && <ScatteredInstances geometry={model.fruit} material={vertexColored} matrices={matrices} />}
        </group>
      ))}
    </group>
  );
}
