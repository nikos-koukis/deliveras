import { grow, StreetSurface, type Point, type WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { MeshStandardMaterial, type BufferGeometry, type Material } from 'three';
import { toCityMaterial } from '../atmosphere/city-material.ts';
import { buildCityMesh } from './city-mesh.ts';
import { buildFlat } from './flat-mesh.ts';
import { QuadMesh, toColor } from './quad-mesh.ts';
import { toMaterial, type Surfaces } from './surfaces.ts';

/** Below the real streets, which hide the part of this ground that is inside the city. */
const GROUND = -0.35;
const ROADS = -0.29;
/** Houses give way to fields this far past the bounds. */
const CITY_REACH = 270;
const [ASPHALT, PAVING] = [toColor('#4a4947'), toColor('#a29c90')];

function buildRoads(roads: WorldData['outskirts']['roads']): BufferGeometry {
  const mesh = new QuadMesh();
  for (const { surface, width, paths } of roads) {
    for (const path of paths) {
      for (let index = 1; index < path.length; index += 1) {
        const [[ax, az], [bx, bz]] = [path[index - 1]!, path[index]!];
        const length = Math.hypot(bx - ax, bz - az);
        if (length < 0.1) continue;
        // Each piece runs on a little, so bends have no gaps.
        const [ux, uz] = [(bx - ax) / length, (bz - az) / length];
        const [sx, sz] = [(-uz * width) / 2, (ux * width) / 2];
        const corner = (x: number, z: number, along: number, side: number): Point => [
          x + ux * along + sx * side,
          z + uz * along + sz * side,
        ];
        const color = surface === StreetSurface.Pedestrian ? PAVING : ASPHALT;
        mesh.ground(
          corner(ax, az, -1, -1),
          corner(ax, az, -1, 1),
          corner(bx, bz, 1, 1),
          corner(bx, bz, 1, -1),
          ROADS,
          color,
        );
      }
    }
  }
  return mesh.build();
}

/** The rest of Patras, for the eye only: ground up to the hills, strips of road and plain buildings. */
export function Outskirts({
  world,
  surfaces,
  walls,
  roofs,
  tiles,
}: {
  world: WorldData;
  surfaces: Surfaces;
  walls: Material;
  roofs: Material;
  tiles: Material;
}): JSX.Element {
  const { ground, roads, chunks, materials } = useMemo(() => {
    const { minX, maxX, minZ, maxZ } = grow(world.bounds, CITY_REACH);
    return {
      ground: buildFlat(world.land, GROUND),
      roads: buildRoads(world.outskirts.roads),
      chunks: buildCityMesh(world.outskirts.buildings, { isBackdrop: true }),
      materials: {
        ground: toCityMaterial(toMaterial(surfaces.concrete), {
          key: 'outskirts',
          color: /* glsl */ `
            {
              vec2 at = vCityPosition.xz;
              vec2 past = max(vec2(${minX.toFixed(1)}, ${minZ.toFixed(1)}) - at, at - vec2(${maxX.toFixed(1)}, ${maxZ.toFixed(1)}));
              float wild = smoothstep(-20.0, 60.0, max(past.x, past.y) + 60.0 * (cityNoise(at * 0.02) - 0.5));
              vec3 field = mix(vec3(0.17, 0.19, 0.09), vec3(0.33, 0.28, 0.17), cityNoise(at * 0.011) * 0.6 + cityNoise(at * 0.05) * 0.4);
              diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.8, 0.76, 0.7) * (0.7 + 0.5 * cityNoise(at * 0.06)), field, wild);
            }
          `,
        }),
        roads: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })),
      },
    };
  }, [world, surfaces]);

  return (
    <group>
      <mesh geometry={ground} material={materials.ground} />
      <mesh geometry={roads} material={materials.roads} />
      {chunks.map((chunk) => (
        <group key={chunk.id}>
          <mesh geometry={chunk.walls} material={walls} />
          {chunk.roofs && <mesh geometry={chunk.roofs} material={roofs} />}
          {chunk.tiles && <mesh geometry={chunk.tiles} material={tiles} />}
        </group>
      ))}
    </group>
  );
}
