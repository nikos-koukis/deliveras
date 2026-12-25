import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type JSX } from 'react';
import type { BufferGeometry, ColorRepresentation, InstancedMesh, Material, Matrix4 } from 'three';
import { toColor } from './quad-mesh.ts';

interface InstancesProps {
  geometry: BufferGeometry;
  material: Material;
  matrices: readonly Matrix4[];
  /** One colour per instance, multiplied with the vertex colours. */
  colors?: readonly ColorRepresentation[] | undefined;
  castShadow?: boolean;
  /** Not drawn further away than this. For things too small to be missed there, metres. */
  reach?: number;
}

/** A static InstancedMesh: transforms are uploaded once. */
export function Instances({
  geometry,
  material,
  matrices,
  colors,
  castShadow = false,
  reach = Infinity,
}: InstancesProps): JSX.Element | null {
  const ref = useRef<InstancedMesh>(null);

  useFrame(({ camera }) => {
    const mesh = ref.current;
    if (!mesh?.boundingSphere || reach === Infinity) return;
    mesh.visible = mesh.boundingSphere.distanceToPoint(camera.position) < reach;
  });

  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    for (const [index, matrix] of matrices.entries()) {
      mesh.setMatrixAt(index, matrix);
      const color = colors?.[index];
      if (color !== undefined) mesh.setColorAt(index, toColor(color));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [matrices, colors]);

  if (matrices.length === 0) return null;
  return (
    <instancedMesh
      key={matrices.length}
      ref={ref}
      args={[geometry, material, matrices.length]}
      castShadow={castShadow}
      receiveShadow
    />
  );
}

const CELL = 160;

interface Cell {
  matrices: Matrix4[];
  colors: ColorRepresentation[];
}

/** Like `Instances`, for things spread over the whole city: split into cells, so those off screen are skipped. */
export function ScatteredInstances({ matrices, colors, ...rest }: InstancesProps): JSX.Element {
  const cells = useMemo(() => {
    const byCell = new Map<string, Cell>();
    for (const [index, matrix] of matrices.entries()) {
      const [x, z] = [matrix.elements[12], matrix.elements[14]];
      const key = `${Math.floor(x / CELL)}:${Math.floor(z / CELL)}`;
      const cell = byCell.get(key) ?? { matrices: [], colors: [] };
      byCell.set(key, cell);
      cell.matrices.push(matrix);
      const color = colors?.[index];
      if (color !== undefined) cell.colors.push(color);
    }
    return [...byCell];
  }, [matrices, colors]);
  return (
    <>
      {cells.map(([key, cell]) => (
        <Instances key={key} {...rest} matrices={cell.matrices} colors={colors && cell.colors} />
      ))}
    </>
  );
}
