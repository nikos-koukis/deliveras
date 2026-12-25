import { SCOOTER_COLORS, type ScooterColor } from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import { useMemo, useRef, type JSX } from 'react';
import { MeshPhysicalMaterial, MeshStandardMaterial, type Group } from 'three';
import type { LivePose } from '../../state/live.ts';
import { cityUniforms, toCityMaterial } from '../atmosphere/city-material.ts';
import { getScooterGeometry, WHEEL } from './scooter-model.ts';

const LABEL_SPOTS: ReadonlyArray<{ at: [number, number, number]; rotY: number }> = [
  { at: [0, 1.06, 1.083], rotY: 0 },
  { at: [0.243, 1.06, 0.86], rotY: Math.PI / 2 },
  { at: [-0.243, 1.06, 0.86], rotY: -Math.PI / 2 },
];
const LIGHT = { head: 9, tail: 0.8, brake: 1.7 } as const;

/** `pose` is read every frame: wheels turn with the speed and the tail light shows braking. */
export function Scooter({ color, pose }: { color: ScooterColor; pose: () => LivePose | undefined }): JSX.Element {
  const { paint, fixed, wheel, headlight, taillight, boxLabel } = getScooterGeometry();
  const wheels = useRef<Array<Group | null>>([]);
  const lastSpeed = useRef(0);
  const head = useRef<MeshStandardMaterial>(null);
  const tail = useRef<MeshStandardMaterial>(null);
  const materials = useMemo(
    () => ({
      paint: toCityMaterial(
        new MeshPhysicalMaterial({
          vertexColors: true,
          color: SCOOTER_COLORS[color],
          roughness: 0.4,
          clearcoat: 1,
          clearcoatRoughness: 0.08,
        }),
      ),
      fixed: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })),
      label: toCityMaterial(new MeshStandardMaterial({ map: boxLabel, roughness: 0.5 })),
    }),
    [color, boxLabel],
  );

  useFrame((_, delta) => {
    const speed = pose()?.speed ?? 0;
    for (const spun of wheels.current) {
      if (spun) spun.rotation.x -= (speed * delta) / WHEEL.radius;
    }
    const isBraking = delta > 0 && (lastSpeed.current - speed) / delta > 3;
    lastSpeed.current = speed;
    const night = cityUniforms.uNight.value;
    if (head.current) head.current.emissiveIntensity = 0.4 + night * LIGHT.head;
    if (tail.current) tail.current.emissiveIntensity = isBraking ? LIGHT.brake : 0.1 + night * LIGHT.tail;
  });

  return (
    <group>
      <mesh geometry={paint} material={materials.paint} castShadow receiveShadow />
      <mesh geometry={fixed} material={materials.fixed} castShadow receiveShadow />
      <mesh geometry={headlight}>
        <meshStandardMaterial ref={head} color="#d8dadb" roughness={0.1} emissive="#ffe9c4" />
      </mesh>
      <mesh geometry={taillight}>
        <meshStandardMaterial ref={tail} color="#5e0f0c" roughness={0.2} emissive="#ff0f08" />
      </mesh>
      {[WHEEL.front, WHEEL.rear].map((z, index) => (
        <group
          key={z}
          ref={(group) => {
            wheels.current[index] = group;
          }}
          position={[0, WHEEL.radius, z]}
        >
          <mesh geometry={wheel} material={materials.fixed} castShadow />
        </group>
      ))}
      {LABEL_SPOTS.map(({ at, rotY }) => (
        <mesh key={rotY} position={at} rotation-y={rotY} material={materials.label}>
          <planeGeometry args={[0.4, 0.125]} />
        </mesh>
      ))}
    </group>
  );
}
