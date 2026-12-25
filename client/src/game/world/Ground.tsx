import { clipRing, grow, type WorldData } from '@deliveras/shared';
import { useEffect, useMemo, type JSX } from 'react';
import {
  DataTexture,
  LinearFilter,
  RGFormat,
  Vector2,
  Vector4,
  type BufferGeometry,
  type MeshStandardMaterial,
} from 'three';
import { RELIEF, toCityMaterial } from '../atmosphere/city-material.ts';
import { buildFlat } from './flat-mesh.ts';
import { createGroundMap } from './ground-map.ts';
import { QuadMesh } from './quad-mesh.ts';
import { FIELD_MARGIN, FIELD_RANGE, ROAD_DEPTH, traceKerbs, type RoadField } from './road-field.ts';
import { buildRoadPaint } from './road-paint.ts';
import { toMaterial, type Surfaces } from './surfaces.ts';

const SQUARE_LIFT = 0.015;

const FIELD_HEAD = /* glsl */ `
uniform sampler2D uField;
uniform vec4 uFieldArea;
/** Metres to the nearest road edge and to the nearest pedestrian street edge; negative inside. */
vec2 toEdges() {
  return texture2D(uField, (vCityPosition.xz - uFieldArea.xy) * uFieldArea.zw).rg * ${(FIELD_RANGE * 2).toFixed(1)} - ${FIELD_RANGE.toFixed(1)};
}
/** Large soft stains, so the repeating photograph does not read as wallpaper. */
float wear(vec2 at) {
  return 0.78 + 0.3 * cityNoise(at * 0.09) + 0.22 * cityNoise(at * 0.37 + 5.0) - 0.1 * cityNoise(at * 1.9);
}
`;

const ROAD = /* glsl */ `
{
  vec2 at = vCityPosition.xz;
  float inside = -toEdges().x;
  diffuseColor.rgb *= wear(at) * vec3(0.74, 0.72, 0.69);
  // Square patches from old roadworks, darker or lighter than the rest.
  vec2 cell = floor(at / 9.0);
  vec2 spot = fract(at / 9.0);
  vec2 low = vec2(cityHash(cell), cityHash(cell + 3.0)) * 0.6;
  vec2 high = low + 0.12 + 0.28 * vec2(cityHash(cell + 5.0), cityHash(cell + 8.0));
  if (cityHash(cell + 11.0) > 0.72 && all(greaterThan(spot, low)) && all(lessThan(spot, high))) {
    diffuseColor.rgb *= 0.66 + 0.2 * cityHash(cell + 13.0);
  }
  // Dust and dirt gather along the kerb, oil drips where the lane runs.
  float gutter = 1.0 - smoothstep(0.05, 0.75, inside);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.145, 0.125) * wear(at * 2.0), gutter * 0.55);
}
`;
const PAVEMENT_EDGE = /* glsl */ `
{
  vec2 at = vCityPosition.xz;
  float outside = toEdges().x;
  diffuseColor.rgb *= wear(at);
  // Marble kerb stone, a metre long each.
  float kerb = 1.0 - smoothstep(0.2, 0.215, outside);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.48, 0.45) * (0.8 + 0.4 * cityNoise(at * 3.0)), kerb);
}
`;

const GROUND_HEAD = /* glsl */ `
uniform sampler2D uGroundMap;
uniform vec4 uGroundArea;
uniform sampler2D uLawn;
uniform sampler2D uEarth;
${RELIEF}
`;
/** Lawns, flower beds of dry weeds and bare earth, wherever the ground map says there is no paving. */
const GREENERY = /* glsl */ `
vec2 groundKind = texture2D(uGroundMap, (vCityPosition.xz - uGroundArea.xy) * uGroundArea.zw).rg;
float soft = 0.0;
float softHeight = 0.0;
{
  vec2 at = vCityPosition.xz;
  // Real edges are never quite straight.
  float ragged = (cityNoise(at * 2.3) - 0.5) * 0.35 + (cityNoise(at * 11.0) - 0.5) * 0.35;
  float lawn = smoothstep(0.42, 0.58, groundKind.r + ragged);
  float wild = smoothstep(0.42, 0.58, groundKind.g + ragged);
  soft = max(lawn, wild);
  if (soft > 0.0) {
    // Two sizes of the same photograph hide its repeats.
    vec3 blades = mix(texture2D(uLawn, at / 2.1).rgb, texture2D(uLawn, at.yx / 5.3 + 0.37).rgb, 0.4);
    float worn = cityNoise(at * 0.13) * 0.6 + cityNoise(at * 0.6) * 0.4;
    vec3 green = blades * mix(vec3(0.5, 0.8, 0.36), vec3(0.8, 0.86, 0.5), smoothstep(0.35, 0.8, worn));
    vec3 soil = mix(texture2D(uEarth, at / 3.1).rgb, texture2D(uEarth, at.yx / 7.7 + 0.21).rgb, 0.4) * vec3(0.86, 0.82, 0.75);
    vec3 weeds = blades * vec3(0.8, 0.86, 0.56);
    vec3 lot = mix(soil, weeds, smoothstep(0.42, 0.62, cityNoise(at * 0.21 + 3.0) * 0.6 + cityNoise(at * 1.3) * 0.4));
    vec3 grown = mix(lot, green, lawn / max(lawn + wild, 0.001));
    softHeight = dot(grown, vec3(0.333)) * 0.16 * soft;
    diffuseColor.rgb = mix(diffuseColor.rgb, grown, soft);
  }
}
`;

/** Bands of darker marble divide the big squares into panels. */
const SQUARE_BANDS = /* glsl */ `
{
  vec2 from = abs(fract(vCityPosition.xz / 9.0) - 0.5) * 9.0;
  vec2 soft = fwidth(vCityPosition.xz);
  vec2 band = 1.0 - smoothstep(vec2(0.3) - soft * 0.5, vec2(0.3) + soft * 0.5, from);
  diffuseColor.rgb *= 1.0 - 0.42 * max(band.x, band.y);
}
`;

function toFieldTexture(field: RoadField): DataTexture {
  const texture = new DataTexture(field.data, field.columns, field.rows, RGFormat);
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  // Rows are two bytes per cell and rarely a multiple of four.
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  return texture;
}

/** The vertical face of every kerb. */
function buildKerbs(field: RoadField): BufferGeometry {
  const mesh = new QuadMesh();
  for (const [a, b] of traceKerbs(field)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 0.01) continue;
    // The road is on the left of each segment, so that is where the stone faces.
    const normal = [(b[1] - a[1]) / length, 0, -(b[0] - a[0]) / length] as const;
    mesh.quad(
      [
        [b[0], -ROAD_DEPTH, b[1]],
        [a[0], -ROAD_DEPTH, a[1]],
        [a[0], 0, a[1]],
        [b[0], 0, b[1]],
      ],
      normal,
      [0, 0, length, ROAD_DEPTH],
    );
  }
  return mesh.build();
}

/** Roads, kerbs, pavements, pedestrian streets and squares. */
export function Ground({
  world,
  field,
  surfaces,
}: {
  world: WorldData;
  field: RoadField;
  surfaces: Surfaces;
}): JSX.Element {
  const geometries = useMemo(() => {
    const area = grow(world.bounds, FIELD_MARGIN);
    const land = world.land.map((ring) => clipRing(ring, area));
    return {
      road: buildFlat(land, -ROAD_DEPTH),
      pavement: buildFlat(land, 0),
      kerbs: buildKerbs(field),
      squares: buildFlat(
        world.squares.filter(({ isPark }) => !isPark).map(({ outline }) => outline),
        SQUARE_LIFT,
      ),
      paint: buildRoadPaint(world, field),
    };
  }, [world, field]);

  const materials = useMemo(() => {
    const uniforms = {
      uField: { value: toFieldTexture(field) },
      uFieldArea: {
        value: new Vector4(field.minX, field.minZ, 1 / (field.columns * field.step), 1 / (field.rows * field.step)),
      },
    };
    const groundMap = createGroundMap(world);
    const greenery = {
      ...uniforms,
      uGroundMap: { value: groundMap.texture },
      uGroundArea: { value: groundMap.area },
      uLawn: { value: surfaces.photos.grass },
      uEarth: { value: surfaces.photos.earth },
    };
    const ground = (material: MeshStandardMaterial, key: string, color: string): MeshStandardMaterial =>
      toCityMaterial(material, { key, uniforms, head: FIELD_HEAD, color });
    return {
      textures: [uniforms.uField.value, groundMap.texture],
      road: ground(toMaterial(surfaces.asphalt, { normalScale: new Vector2(0.8, 0.8) }), 'road', ROAD),
      pavement: toCityMaterial(toMaterial(surfaces.sidewalk), {
        key: 'pavement',
        uniforms: greenery,
        head: FIELD_HEAD + GROUND_HEAD,
        color: /* glsl */ `
          if (toEdges().x < 0.0 || toEdges().y < 0.0) discard;
          // Half of a blurred copy keeps the narrow joints from flickering into a grid.
          diffuseColor.rgb = mix(diffuseColor.rgb, texture2D(map, vMapUv, 4.0).rgb, 0.5);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.5) * 1.12;
          ${GREENERY}
          ${PAVEMENT_EDGE}
        `,
        surface: 'roughnessFactor = mix(roughnessFactor, 1.0, soft);',
        // Grass has no paving joints under it.
        normal: /* glsl */ `
          normal = relief(normalize(mix(normal, (viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz, soft)), softHeight);
        `,
      }),
      pedestrian: ground(
        toMaterial(surfaces.pedestrian),
        'pedestrian',
        /* glsl */ `
          if (toEdges().x < 0.0 || toEdges().y >= 0.0) discard;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))), 0.45) * 1.45;
          // A darker drain line runs along both sides.
          diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.12, 0.16, abs(toEdges().y + 0.9)));
          ${PAVEMENT_EDGE}
        `,
      ),
      squares: ground(
        toMaterial(surfaces.plaza),
        'square',
        `if (toEdges().x < 0.0) discard;${PAVEMENT_EDGE}${SQUARE_BANDS}`,
      ),
      kerbs: toCityMaterial(toMaterial(surfaces.concrete, { color: '#d8d2c6' })),
      paint: ground(
        toMaterial(surfaces.asphalt, {
          map: null,
          color: '#d9d7d0',
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
        'paint',
        // Tyres have worn the paint through in places.
        /* glsl */ `
          if (cityNoise(vCityPosition.xz * 7.0) * 0.6 + cityNoise(vCityPosition.xz * 23.0) * 0.4 > 0.71) discard;
          diffuseColor.rgb *= 0.55 + 0.5 * cityNoise(vCityPosition.xz * 2.3);
        `,
      ),
    };
  }, [world, field, surfaces]);
  useEffect(
    () => () => {
      for (const texture of materials.textures) texture.dispose();
    },
    [materials],
  );

  return (
    <group>
      <mesh geometry={geometries.road} material={materials.road} receiveShadow />
      <mesh geometry={geometries.kerbs} material={materials.kerbs} receiveShadow />
      <mesh geometry={geometries.pavement} material={materials.pavement} receiveShadow />
      <mesh geometry={geometries.pavement} material={materials.pedestrian} receiveShadow />
      <mesh geometry={geometries.squares} material={materials.squares} receiveShadow />
      <mesh geometry={geometries.paint} material={materials.paint} receiveShadow />
    </group>
  );
}
