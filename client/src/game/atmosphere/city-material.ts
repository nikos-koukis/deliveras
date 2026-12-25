import { Color, MeshStandardMaterial, Vector3, Vector4, type IUniform, type Texture } from 'three';

/** Shared by every material of the city and updated once per frame by `Daylight`. */
export const cityUniforms = {
  uNight: { value: 0 },
  uTime: { value: 0 },
  uLitHomes: { value: 0 },
  uLitShops: { value: 0 },
  /** Towards the sun or the moon. */
  uLight: { value: new Vector3(0, 1, 0) },
  /** Colour of the open sky: what dark rooms and curtains pick up by day. */
  uSkyGlow: { value: new Color() },
  /** Colour of the haze at the horizon. */
  uHaze: { value: new Color() },
  /** Tint of all light that does not come straight from the sun. */
  uShade: { value: new Color('white') },
  /** The glow of all street lamps and shop windows, drawn from above. */
  uLampMap: { value: null as Texture | null },
  /** minX, minZ, 1/width, 1/depth of the lamp map. */
  uLampArea: { value: new Vector4(0, 0, 1, 1) },
};

/** GLSL added to a standard material. Each piece runs right after the three.js step it is named for. */
export interface CityShader {
  /** Identifies the program: materials with the same key must have the same code. */
  key: string;
  uniforms?: Record<string, IUniform>;
  vertexHead?: string;
  /** May move `transformed` (object space). */
  vertexMove?: string;
  vertexMain?: string;
  head?: string;
  /** May change `diffuseColor`. */
  color?: string;
  /** May change `roughnessFactor` and `metalnessFactor`. */
  surface?: string;
  /** May change `normal` (view space). */
  normal?: string;
  /** May add to `totalEmissiveRadiance`. */
  emissive?: string;
  /** May scale `reflectedLight`. */
  light?: string;
}

const VERTEX_HEAD = /* glsl */ `
varying vec3 vCityPosition;
varying vec3 vCityNormal;
`;
const VERTEX_MAIN = /* glsl */ `
{
  vec4 cityAt = vec4(transformed, 1.0);
  vec3 cityFacing = objectNormal;
  #ifdef USE_INSTANCING
    cityAt = instanceMatrix * cityAt;
    cityFacing = mat3(instanceMatrix) * cityFacing;
  #endif
  vCityPosition = (modelMatrix * cityAt).xyz;
  vCityNormal = normalize(mat3(modelMatrix) * cityFacing);
}
`;
const HEAD = /* glsl */ `
uniform float uNight;
uniform float uTime;
uniform float uLitHomes;
uniform float uLitShops;
uniform vec3 uLight;
uniform vec3 uSkyGlow;
uniform vec3 uHaze;
uniform vec3 uShade;
uniform sampler2D uLampMap;
uniform vec4 uLampArea;
varying vec3 vCityPosition;
varying vec3 vCityNormal;

/** Light from a sign with a lamp behind it. Pale panels are held back so their text stays readable. */
vec3 litSign(vec3 paint) {
  return paint * (1.0 - 0.72 * dot(paint, vec3(0.3, 0.6, 0.1)));
}

float cityHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float cityNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cityHash(i), cityHash(i + vec2(1, 0)), f.x), mix(cityHash(i + vec2(0, 1)), cityHash(i + vec2(1, 1)), f.x), f.y);
}
/** Light from the lamps nearby. Hundreds of real lights would be far too slow. */
vec3 lampLight(vec3 at, vec3 facing) {
  vec2 spot = (at.xz + facing.xz * 1.6 - uLampArea.xy) * uLampArea.zw;
  vec3 glow = texture2D(uLampMap, spot).rgb;
  float height = 1.0 - smoothstep(4.0, 11.0, at.y);
  return (glow * 0.6 + glow * glow * 1.5) * height * (0.42 + 0.58 * max(facing.y, 0.0)) * uNight;
}
`;
const LIGHT = /* glsl */ `
reflectedLight.indirectDiffuse *= uShade;
reflectedLight.indirectDiffuse += diffuseColor.rgb * (1.0 - metalnessFactor) * lampLight(vCityPosition, normalize(vCityNormal));
`;

/** For photographs without a normal map: tilts the surface by a height, which must be a value of the whole pixel. */
export const RELIEF = /* glsl */ `
vec3 relief(vec3 facing, float height) {
  vec3 across = dFdx(vCityPosition);
  vec3 up = dFdy(vCityPosition);
  vec3 at = (viewMatrix * vec4(across, 0.0)).xyz;
  vec3 over = (viewMatrix * vec4(up, 0.0)).xyz;
  vec3 r1 = cross(over, facing);
  vec3 r2 = cross(facing, at);
  float det = dot(at, r1);
  // Far away a pixel covers many stones: no relief is better than noise.
  float near = 1.0 - smoothstep(0.02, 0.09, length(across) + length(up));
  vec3 slope = sign(det) * (clamp(dFdx(height), -0.05, 0.05) * r1 + clamp(dFdy(height), -0.05, 0.05) * r2) * near;
  return normalize(abs(det) * facing - slope);
}
`;

const after = (source: string, chunk: string, code: string | undefined): string =>
  code ? source.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`) : source;

/** Lets a standard material see the street lamps, and adds the material's own shader code. */
export function toCityMaterial<Material extends MeshStandardMaterial>(
  material: Material,
  shader?: CityShader,
): Material {
  material.onBeforeCompile = (program) => {
    Object.assign(program.uniforms, cityUniforms, shader?.uniforms);
    let vertex = after(program.vertexShader, 'common', VERTEX_HEAD + (shader?.vertexHead ?? ''));
    vertex = after(vertex, 'project_vertex', VERTEX_MAIN + (shader?.vertexMain ?? ''));
    program.vertexShader = after(vertex, 'begin_vertex', shader?.vertexMove);
    let fragment = after(program.fragmentShader, 'common', HEAD + (shader?.head ?? ''));
    fragment = after(fragment, 'color_fragment', shader?.color);
    fragment = after(fragment, 'metalnessmap_fragment', shader?.surface);
    fragment = after(fragment, 'normal_fragment_maps', shader?.normal);
    fragment = after(fragment, 'emissivemap_fragment', shader?.emissive);
    program.fragmentShader = after(fragment, 'lights_fragment_end', (shader?.light ?? '') + LIGHT);
  };
  material.customProgramCacheKey = () => `city:${shader?.key ?? 'plain'}`;
  return material;
}

/** A printed board that is lit from inside once it gets dark. With `isCutOut` it has the shape of its picture. */
export function createSignMaterial(map: Texture, glow: number, isCutOut = false): MeshStandardMaterial {
  const alphaTest = isCutOut ? 0.5 : 0;
  return toCityMaterial(new MeshStandardMaterial({ map, color: '#d6d6d6', roughness: 0.5, alphaTest }), {
    key: `sign-${glow}`,
    emissive: `totalEmissiveRadiance += diffuseColor.rgb * 0.05 + litSign(diffuseColor.rgb) * uNight * ${glow.toFixed(2)};`,
  });
}
