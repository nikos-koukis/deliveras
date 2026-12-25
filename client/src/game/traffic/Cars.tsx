import type { WorldData } from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, type JSX } from 'react';
import { cityUniforms } from '../atmosphere/city-material.ts';
import { CarFleet } from './car-fleet.ts';

export function Cars({ parked }: { parked: WorldData['cars'] }): JSX.Element {
  const fleet = useMemo(() => new CarFleet(parked), [parked]);
  useEffect(() => () => fleet.dispose(), [fleet]);
  useFrame(({ camera }) => fleet.update(camera.position, cityUniforms.uNight.value));
  return <primitive object={fleet.group} />;
}
