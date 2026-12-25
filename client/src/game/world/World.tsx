import { useMemo, type JSX } from 'react';
import { MeshStandardMaterial } from 'three';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { Buildings } from './Buildings.tsx';
import { CityColliders } from './CityColliders.tsx';
import { Ground } from './Ground.tsx';
import { Scenery } from './Scenery.tsx';
import { Signs } from './Signs.tsx';
import { Storefronts } from './Storefronts.tsx';
import { Landmarks } from './Landmarks.tsx';
import type { Surfaces } from './surfaces.ts';
import { Waterfront } from './Waterfront.tsx';
import type { City } from './world-data.ts';

export function World({ city, surfaces }: { city: City; surfaces: Surfaces }): JSX.Element {
  const { world, field } = city;
  const vertexColored = useMemo(
    () => toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })),
    [],
  );
  return (
    <>
      <Ground world={world} field={field} surfaces={surfaces} />
      <Buildings world={world} surfaces={surfaces} />
      <Signs world={world} />
      <Storefronts city={city} vertexColored={vertexColored} />
      <Landmarks world={world} surfaces={surfaces} />
      <Waterfront world={world} field={field} surfaces={surfaces} vertexColored={vertexColored} />
      <Scenery world={world} surfaces={surfaces} vertexColored={vertexColored} />
      <CityColliders world={world} />
    </>
  );
}
