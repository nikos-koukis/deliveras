import { BackSide, Color, ShaderMaterial, Vector3 } from 'three';

const vertexShader = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  vec4 at = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
  // Always at the far plane, whatever the camera's range.
  gl_Position = at.xyww;
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSun;
uniform vec3 uMoon;
uniform vec3 uSunColor;
uniform float uNight;
uniform float uTime;
/** 0 while the sky is captured for reflections: a tiny hot disc would only sparkle. */
uniform float uDisc;
varying vec3 vDirection;

float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float sum = 0.0;
  float weight = 0.5;
  for (int octave = 0; octave < 5; octave++) {
    sum += weight * noise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p;
    weight *= 0.5;
  }
  return sum;
}

void main() {
  vec3 d = normalize(vDirection);
  float up = max(d.y, 0.0);
  vec3 color = mix(uHorizon, uZenith, pow(up, 0.42));

  float toSun = max(dot(d, uSun), 0.0);
  float low = 1.0 - smoothstep(0.0, 0.5, abs(uSun.y));
  color += uSunColor * (pow(toSun, 6.0) * 0.22 * low + pow(toSun, 60.0) * 0.35) * (1.0 - uNight);

  // Thin high clouds, lit from the sun's side.
  if (d.y > 0.015) {
    vec2 at = d.xz / (d.y + 0.12) * 1.1 + uTime * vec2(0.004, 0.0015);
    float body = fbm(at + fbm(at * 1.7) * 0.7);
    float cover = smoothstep(0.52, 0.86, body) * smoothstep(0.015, 0.16, d.y);
    float lit = 0.55 + 0.45 * smoothstep(0.0, 0.25, body - fbm(at + uSun.xz * 0.18));
    vec3 day = mix(uHorizon, vec3(1.0), 0.55) * lit + uSunColor * pow(toSun, 5.0) * 0.4;
    color = mix(color, mix(day, uHorizon * 1.25, uNight), cover * 0.72);
  }

  if (uNight > 0.02 && d.y > 0.0) {
    // Cells of about half a degree; a star is a point near the middle of its cell, a pixel or so wide.
    vec2 grid = vec2(atan(d.z, d.x) * 120.0 * sqrt(1.0 - d.y * d.y * 0.9), asin(d.y) * 120.0);
    vec2 cell = floor(grid);
    vec2 offset = vec2(hash(cell + 1.7), hash(cell + 4.1)) * 0.6 + 0.2;
    float size = max(fwidth(d.y) * 120.0, 0.02);
    float point = 1.0 - smoothstep(size * 0.5, size * 1.2, length(fract(grid) - offset));
    float bright = pow(hash(cell + 9.3), 6.0);
    color += vec3(0.85, 0.9, 1.0) * step(0.93, hash(cell)) * point * bright * smoothstep(0.03, 0.4, d.y) * uNight * uNight * 1.6 * uDisc;
    float toMoon = dot(d, uMoon);
    color += vec3(0.75, 0.82, 1.0) * (smoothstep(0.99955, 0.9997, toMoon) * 2.2 + pow(max(toMoon, 0.0), 300.0) * 0.18) * uNight * uDisc;
  }
  color += uSunColor * smoothstep(0.99955, 0.99985, dot(d, uSun)) * 22.0 * uDisc;

  // Under the horizon: light bounced off a sunny (or lamp-lit) street, for the reflections.
  vec3 ground = uHorizon * mix(0.42, 0.7, uNight) * vec3(1.0, 0.94, 0.86);
  color = mix(color, ground, smoothstep(0.0, -0.06, d.y));
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** One analytic sky for all hours: sun, moon, stars and drifting clouds. */
export function createSkyMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader,
    fragmentShader,
    side: BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenith: { value: new Color() },
      uHorizon: { value: new Color() },
      uSun: { value: new Vector3() },
      uMoon: { value: new Vector3() },
      uSunColor: { value: new Color() },
      uNight: { value: 0 },
      uTime: { value: 0 },
      uDisc: { value: 1 },
    },
  });
}
