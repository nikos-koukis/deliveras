/** Ripples from two layers of moving noise. `scale` is waves per metre. */
export const ripples = (scale: number, strength: number, distance: number): string => /* glsl */ `
  {
    vec2 at = vCityPosition.xz * ${scale.toFixed(3)};
    float e = 0.12;
    vec2 a = at + vec2(uTime * 0.35, uTime * 0.22);
    vec2 b = at * 1.9 - vec2(uTime * 0.27, uTime * 0.4);
    float h = cityNoise(a) + 0.5 * cityNoise(b);
    vec2 slope = vec2(cityNoise(a + vec2(e, 0.0)) + 0.5 * cityNoise(b + vec2(e, 0.0)) - h, cityNoise(a + vec2(0.0, e)) + 0.5 * cityNoise(b + vec2(0.0, e)) - h) / e;
    float fade = 1.0 - smoothstep(${(distance * 0.2).toFixed(1)}, ${distance.toFixed(1)}, distance(vCityPosition, cameraPosition));
    normal = normalize((viewMatrix * vec4(normalize(vec3(-slope.x, 1.0 / (${strength.toFixed(2)} * (0.25 + 0.75 * fade)), -slope.y)), 0.0)).xyz);
  }
`;

/** Far shapes keep part of their colour instead of dissolving in the fog: they are the riders' compass. */
export const throughHaze = (amount: number): { light: string; emissive: string } => ({
  light: /* glsl */ `
    reflectedLight.directDiffuse *= ${(1 - amount).toFixed(2)};
    reflectedLight.indirectDiffuse *= ${(1 - amount).toFixed(2)};
  `,
  emissive: /* glsl */ `totalEmissiveRadiance += uHaze * ${amount.toFixed(2)};`,
});
