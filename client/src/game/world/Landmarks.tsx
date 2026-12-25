import type { Landmark, WorldData } from '@deliveras/shared';
import { useMemo, type JSX } from 'react';
import { DoubleSide, MeshStandardMaterial, type BufferGeometry, type Material } from 'three';
import { RELIEF, toCityMaterial } from '../atmosphere/city-material.ts';
import { createFerry, createLighthouse } from './backdrop.ts';
import { createCastleOnHill } from './castle.ts';
import { createChurch } from './church.ts';
import { createCastle, createFountain, createTheatre, DEFAULT_SIZE, type FountainModel } from './landmarks.ts';
import { ripples, throughHaze } from './far-materials.ts';
import { createOdeon, createRuin } from './ruins.ts';
import type { Surfaces } from './surfaces.ts';

/** On the fallback map the hill needs room: it stands just outside the streets, in its true direction. */
const CASTLE_CLEARANCE = 165;

/** Floodlights at the foot of a monument. They also help riders find their way at night. */
const FLOODLIT = /* glsl */ `
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * uNight * 0.3
    * (0.2 + 0.8 * exp(-vCityPosition.y * 0.13)) * (1.0 - 0.8 * abs(normalize(vCityNormal).y));
`;

function createMaterials(surfaces: Surfaces) {
  const stoneUniforms = { uStone: { value: surfaces.photos['stone-wall'] } };
  const earthUniforms = {
    uLawn: { value: surfaces.photos.grass },
    uEarth: { value: surfaces.photos.earth },
  };
  return {
    stone: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), {
      key: 'stone',
      color: /* glsl */ `
        diffuseColor.rgb *= 0.74 + 0.3 * cityNoise(vCityPosition.xz * 1.1 + vCityPosition.y * 0.7) + 0.16 * cityNoise(vCityPosition.xy * 5.0 + vCityPosition.z * 5.0);
      `,
      emissive: FLOODLIT,
    }),
    plaster: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }), {
      key: 'plastered',
      // Rain leaves long marks on plaster, not the veins of marble.
      color: /* glsl */ `
        diffuseColor.rgb *= 0.86 + 0.14 * cityNoise(vec2((vCityPosition.x + vCityPosition.z) * 1.6, vCityPosition.y * 0.18)) + 0.06 * cityNoise(vCityPosition.xy * 6.0 + vCityPosition.z * 6.0);
      `,
      emissive: FLOODLIT,
    }),
    masonry: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), {
      key: 'masonry',
      uniforms: stoneUniforms,
      head: `uniform sampler2D uStone;\n${RELIEF}`,
      // The photograph is projected along the three axes, so round towers need no coordinates.
      color: /* glsl */ `
        vec3 stoneSide = pow(abs(normalize(vCityNormal)), vec3(6.0));
        stoneSide /= stoneSide.x + stoneSide.y + stoneSide.z;
        vec3 stoneAt = vCityPosition / 2.6;
        vec3 stonePhoto = texture2D(uStone, stoneAt.zy).rgb * stoneSide.x
          + texture2D(uStone, stoneAt.xz).rgb * stoneSide.y + texture2D(uStone, stoneAt.xy).rgb * stoneSide.z;
        float stoneTone = dot(stonePhoto, vec3(0.333));
        diffuseColor.rgb *= mix(stonePhoto * 2.6, vec3(1.0), 0.18) * (0.8 + 0.35 * cityNoise(vCityPosition.xz * 0.2 + vCityPosition.y * 0.13));
      `,
      normal: 'normal = relief(normal, stoneTone * 0.055);',
      emissive: FLOODLIT,
    }),
    hill: toCityMaterial(new MeshStandardMaterial({ roughness: 1 }), {
      key: 'hill',
      uniforms: earthUniforms,
      head: 'uniform sampler2D uLawn;\nuniform sampler2D uEarth;',
      color: /* glsl */ `
        {
          vec2 at = vCityPosition.xz + vCityPosition.y * 0.5;
          vec3 grass = texture2D(uLawn, at / 2.6).rgb * vec3(0.8, 0.84, 0.54);
          vec3 earth = texture2D(uEarth, at / 3.1).rgb * vec3(0.86, 0.82, 0.74);
          float steep = 1.0 - normalize(vCityNormal).y;
          float bare = smoothstep(0.35, 0.65, cityNoise(at * 0.16) * 0.6 + cityNoise(at * 0.7) * 0.4 + steep * 0.35);
          diffuseColor.rgb = mix(grass, earth, bare) * (0.75 + 0.4 * cityNoise(at * 0.07));
        }
      `,
    }),
    fountain: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), {
      key: 'fountain',
      color: /* glsl */ `diffuseColor.rgb *= 0.8 + 0.35 * cityNoise(vCityPosition.xz * 1.7 + vCityPosition.y);`,
      // The lamps in the basin shine up at the bowls and the lions.
      emissive: /* glsl */ `
        totalEmissiveRadiance += (diffuseColor.rgb + 0.12) * vec3(0.25, 0.9, 1.0) * uNight
          * (0.3 - 0.35 * normalize(vCityNormal).y) * smoothstep(1.05, 1.25, vCityPosition.y) * (1.0 - smoothstep(1.5, 6.5, vCityPosition.y));
      `,
    }),
    water: toCityMaterial(new MeshStandardMaterial({ color: '#2c5a5c', roughness: 0.06 }), {
      key: 'pool',
      // Lamps under the water at night.
      emissive: 'totalEmissiveRadiance += vec3(0.05, 0.42, 0.5) * uNight;',
      normal: ripples(3.2, 0.22, 120),
    }),
    falls: toCityMaterial(
      new MeshStandardMaterial({
        color: '#e8f2f4',
        roughness: 0.2,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
      {
        key: 'falls',
        color: /* glsl */ `
          {
            float turn = atan(vCityPosition.x - cameraPosition.x, vCityPosition.z - cameraPosition.z);
            float strand = cityNoise(vec2((vCityPosition.x + vCityPosition.z) * 9.0 + turn, vCityPosition.y * 1.3 + uTime * 5.0));
            diffuseColor.a = smoothstep(0.52, 0.85, strand) * 0.55;
            diffuseColor.rgb *= 1.0 - 0.5 * uNight;
          }
        `,
      },
    ),
    ferry: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), {
      key: 'ferry',
      // Lights along the decks, and behind most of the dark strips of windows.
      emissive: /* glsl */ `
        {
          float pane = 1.0 - smoothstep(0.03, 0.05, dot(diffuseColor.rgb, vec3(0.333)));
          float lit = step(0.3, cityHash(floor(vec2(vCityPosition.x + vCityPosition.z, vCityPosition.y) / vec2(2.6, 3.0))));
          float decks = smoothstep(7.0, 9.0, vCityPosition.y);
          totalEmissiveRadiance += (pane * lit * vec3(1.5, 1.05, 0.6) + diffuseColor.rgb * vec3(0.3, 0.26, 0.2)) * decks * uNight;
        }
      `,
    }),
    lighthouse: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), {
      key: 'lighthouse',
      // One slow flash every five seconds.
      emissive: /* glsl */ `
        float lens = step(13.5, vCityPosition.y) * step(vCityPosition.y, 15.5);
        totalEmissiveRadiance += diffuseColor.rgb * uNight * (0.12 + lens * (1.0 + 14.0 * pow(max(0.0, sin(uTime * 1.2566)), 12.0)));
      `,
    }),
    far: toCityMaterial(new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, fog: false }), {
      key: 'far',
      ...throughHaze(0.25),
    }),
  };
}
type Materials = ReturnType<typeof createMaterials>;

interface Part {
  geometry: BufferGeometry;
  material: Material;
  castShadow?: boolean;
}
interface Model {
  parts: Part[];
  /** Models that follow an outline already are where they belong. */
  at: readonly [number, number, number];
  rotY: number;
}

const fountainParts = ({ stone, water, falls }: FountainModel, materials: Materials): Part[] => [
  { geometry: stone, material: materials.fountain, castShadow: true },
  { geometry: water, material: materials.water },
  { geometry: falls, material: materials.falls },
];

function toModel(landmark: Landmark, materials: Materials, bounds: WorldData['bounds']): Model {
  const { kind, at, rotY, size, outline, foot, hasDome = true } = landmark;
  const standing = (parts: Part[]): Model => ({ parts, at: [at[0], 0, at[1]], rotY });
  const inPlace = (parts: Part[]): Model => ({ parts, at: [0, 0, 0], rotY: 0 });
  switch (kind) {
    case 'fountain':
      return standing(fountainParts(createFountain((size ?? DEFAULT_SIZE.fountain)[0] / 2), materials));
    case 'theatre':
      return standing([
        { geometry: createTheatre(size ?? DEFAULT_SIZE.theatre), material: materials.stone, castShadow: true },
      ]);
    case 'church': {
      const [width, depth] = size ?? DEFAULT_SIZE.church;
      const seed = Math.abs(Math.sin(at[0] * 0.37 + at[1] * 0.71));
      const geometry = createChurch({ width, depth, hasDome, seed });
      return standing([{ geometry, material: materials.plaster, castShadow: true }]);
    }
    case 'odeon':
      return standing([
        { geometry: createOdeon(size ?? DEFAULT_SIZE.odeon), material: materials.masonry, castShadow: true },
      ]);
    case 'ruin':
      return inPlace([{ geometry: createRuin(outline ?? []), material: materials.masonry, castShadow: true }]);
    case 'lighthouse':
      return standing([{ geometry: createLighthouse(), material: materials.lighthouse }]);
    case 'ferry':
      return standing([{ geometry: createFerry(), material: materials.ferry, castShadow: true }]);
    case 'castle': {
      if (outline && foot) {
        const { walls, hill } = createCastleOnHill(outline, foot);
        return inPlace([
          { geometry: walls, material: materials.masonry, castShadow: true },
          { geometry: hill, material: materials.hill },
        ]);
      }
      const z = Math.max(at[1], bounds.maxZ + CASTLE_CLEARANCE);
      return { parts: [{ geometry: createCastle(), material: materials.far }], at: [at[0], 0, z], rotY };
    }
  }
}

/** Everything riders steer by: churches, fountains, the theatre, the Odeon, the castle, the port. */
export function Landmarks({ world, surfaces }: { world: WorldData; surfaces: Surfaces }): JSX.Element {
  const models = useMemo(() => {
    const materials = createMaterials(surfaces);
    return world.landmarks
      .filter(({ kind, outline }) => kind !== 'ruin' || outline)
      .map((landmark) => toModel(landmark, materials, world.bounds));
  }, [world, surfaces]);
  return (
    <group>
      {models.map(({ parts, at, rotY }, index) => (
        <group key={index} position={at} rotation-y={rotY}>
          {parts.map(({ geometry, material, castShadow = false }) => (
            <mesh key={geometry.uuid} geometry={geometry} material={material} castShadow={castShadow} receiveShadow />
          ))}
        </group>
      ))}
    </group>
  );
}
