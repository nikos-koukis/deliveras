import { useFrame } from '@react-three/fiber';
import { useRef, type JSX } from 'react';
import type { SpotLight } from 'three';
import { Phase, useGame } from '../../state/game-store.ts';
import { live } from '../../state/live.ts';
import { cityUniforms } from '../atmosphere/city-material.ts';

const BEAM = { intensity: 62, height: 1.05, ahead: 0.7, reach: 14 } as const;

/**
 * The rider's own headlight. It stays in the scene even by day and on the landing page:
 * adding a light later would make three.js compile every material again, mid-ride.
 */
export function Headlight(): JSX.Element {
  const light = useRef<SpotLight>(null);

  useFrame(() => {
    if (!light.current) return;
    const isRiding = useGame.getState().phase === Phase.Riding;
    light.current.intensity = isRiding ? cityUniforms.uNight.value * BEAM.intensity : 0;
    const { x, z, rotY } = live.me;
    const [forwardX, forwardZ] = [-Math.sin(rotY), -Math.cos(rotY)];
    light.current.position.set(x + forwardX * BEAM.ahead, BEAM.height, z + forwardZ * BEAM.ahead);
    light.current.target.position.set(x + forwardX * BEAM.reach, 0, z + forwardZ * BEAM.reach);
    light.current.target.updateMatrixWorld();
  });

  return <spotLight ref={light} color="#ffe6bd" angle={0.46} penumbra={1} distance={48} decay={1.5} intensity={0} />;
}
