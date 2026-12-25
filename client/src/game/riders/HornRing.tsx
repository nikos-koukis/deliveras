import { useFrame } from '@react-three/fiber';
import { useRef, type JSX } from 'react';
import { DoubleSide, type Group, type Mesh, type MeshBasicMaterial } from 'three';
import { live } from '../../state/live.ts';

const DURATION = 0.9;
const RINGS = [0, 0.14, 0.28] as const;
const REACH = 9;

/** Expanding sound waves on the road whenever this rider honks. */
export function HornRing({ riderId }: { riderId: string }): JSX.Element {
  const group = useRef<Group>(null);

  useFrame(() => {
    if (!group.current) return;
    const age = (performance.now() - (live.honkedAt.get(riderId) ?? -Infinity)) / 1000;
    group.current.visible = age < DURATION + RINGS[2];
    if (!group.current.visible) return;
    for (const [index, child] of group.current.children.entries()) {
      const progress = (age - RINGS[index]!) / DURATION;
      child.visible = progress > 0 && progress < 1;
      if (!child.visible) continue;
      child.scale.setScalar(1 + progress * REACH);
      ((child as Mesh).material as MeshBasicMaterial).opacity = 0.85 * (1 - progress) ** 1.5;
    }
  });

  return (
    <group ref={group} position-y={0.35} visible={false}>
      {RINGS.map((delay) => (
        <mesh key={delay} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.92, 1, 40]} />
          <meshBasicMaterial color="#ffb347" transparent depthWrite={false} side={DoubleSide} />
        </mesh>
      ))}
    </group>
  );
}
