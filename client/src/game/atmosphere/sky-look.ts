import { Color, MathUtils, Vector3 } from 'three';

/** Everything the light depends on at one moment of the day. */
export interface SkyLook {
  /** Towards the sun by day and the moon by night: whichever casts the shadows. */
  lightDirection: Vector3;
  lightColor: Color;
  lightIntensity: number;
  sunDirection: Vector3;
  zenith: Color;
  horizon: Color;
  /** 0 by day, 1 once the lamps are fully on. */
  night: number;
  /** Share of homes with a light on. */
  litHomes: number;
  /** Shop lights, 0 to 1. */
  litShops: number;
  exposure: number;
}

const SUNRISE = 6.5;
const SUNSET = 19.5;
const NOON_ELEVATION = 58;
/** True compass directions in world axes: the city grid is turned 44° from north. */
const EAST = new Vector3(0.717, 0, 0.697);
const SOUTH = new Vector3(-0.697, 0, 0.717);
const MOON_ELEVATION = 46;

interface Key {
  /** Sun elevation in degrees. */
  at: number;
  zenith: string;
  horizon: string;
  sun: string;
  intensity: number;
  exposure: number;
}

/** Colours are HDR-neutral; `exposure` does what a camera would. */
const KEYS: readonly Key[] = [
  { at: -14, zenith: '#0a1024', horizon: '#2b2b3a', sun: '#ff7a3a', intensity: 0, exposure: 1.6 },
  { at: -7, zenith: '#0f1d44', horizon: '#3a3f63', sun: '#ff7a3a', intensity: 0, exposure: 1.45 },
  { at: -2, zenith: '#2a4a80', horizon: '#c98468', sun: '#ff7a3a', intensity: 0, exposure: 1.3 },
  { at: 3, zenith: '#4674ac', horizon: '#eab183', sun: '#ff9550', intensity: 2.6, exposure: 1.12 },
  { at: 12, zenith: '#4c86c6', horizon: '#ead0ae', sun: '#ffc48a', intensity: 4.6, exposure: 1 },
  { at: 30, zenith: '#3c7ac8', horizon: '#bdd3e4', sun: '#ffe7c8', intensity: 6, exposure: 0.92 },
  { at: 58, zenith: '#2f6dc0', horizon: '#b5cfe4', sun: '#fff3e0', intensity: 6.6, exposure: 0.88 },
];
const MOONLIGHT = { color: new Color('#a9c0ff'), intensity: 0.6 } as const;

export function createSkyLook(): SkyLook {
  return {
    lightDirection: new Vector3(),
    lightColor: new Color(),
    lightIntensity: 0,
    sunDirection: new Vector3(),
    zenith: new Color(),
    horizon: new Color(),
    night: 0,
    litHomes: 0,
    litShops: 0,
    exposure: 1,
  };
}

/** Points `out` along the arc from east over the south to west. `turn` runs from 0 to 1. */
function arc(out: Vector3, turn: number, elevation: number): Vector3 {
  const angle = turn * Math.PI;
  const radians = MathUtils.degToRad(elevation);
  return out
    .copy(EAST)
    .multiplyScalar(Math.cos(angle))
    .addScaledVector(SOUTH, Math.sin(angle))
    .multiplyScalar(Math.cos(radians))
    .setY(Math.sin(radians));
}

const from = new Color();

/** Fills `out` for an hour of the day (0 to 24). */
export function setSkyLook(out: SkyLook, hour: number): SkyLook {
  const isDay = hour >= SUNRISE && hour < SUNSET;
  const dayTurn = (hour - SUNRISE) / (SUNSET - SUNRISE);
  const nightTurn = ((hour - SUNSET + 24) % 24) / (24 - (SUNSET - SUNRISE));
  const elevation = isDay
    ? Math.sin(dayTurn * Math.PI) * NOON_ELEVATION
    : -Math.sin(nightTurn * Math.PI) * NOON_ELEVATION;
  arc(out.sunDirection, isDay ? dayTurn : 1 + nightTurn, elevation);

  const next = Math.max(
    1,
    KEYS.findIndex((key) => key.at >= elevation),
  );
  const [low, high] = [KEYS[next - 1]!, KEYS[next]!];
  const share = MathUtils.clamp((elevation - low.at) / (high.at - low.at), 0, 1);
  out.zenith.set(low.zenith).lerp(from.set(high.zenith), share);
  out.horizon.set(low.horizon).lerp(from.set(high.horizon), share);
  out.exposure = MathUtils.lerp(low.exposure, high.exposure, share);
  out.night = 1 - MathUtils.smoothstep(elevation, -4, 5);

  const sunIntensity = MathUtils.lerp(low.intensity, high.intensity, share) * MathUtils.smoothstep(elevation, -1, 1.5);
  // Swap sun for moon while neither is bright, so the shadows never jump in plain sight.
  if (elevation > -1) {
    out.lightDirection.copy(out.sunDirection).setY(Math.max(out.sunDirection.y, 0.07)).normalize();
    out.lightColor.set(low.sun).lerp(from.set(high.sun), share);
    out.lightIntensity = sunIntensity;
  } else {
    arc(out.lightDirection, MathUtils.lerp(0.2, 0.8, nightTurn), MOON_ELEVATION);
    out.lightColor.copy(MOONLIGHT.color);
    out.lightIntensity = MOONLIGHT.intensity * MathUtils.smoothstep(-elevation, 2, 9);
  }

  const evening = MathUtils.smoothstep(hour, 17.5, 20.5) * (1 - MathUtils.smoothstep(hour, 22.5, 24));
  const morning = MathUtils.smoothstep(hour, 5.5, 7) * (1 - MathUtils.smoothstep(hour, 7, 8.5));
  out.litHomes = 0.08 * out.night + 0.55 * evening + 0.25 * morning;
  out.litShops = MathUtils.lerp(0.4, 1, out.night) * (hour > 23 || hour < 7 ? 0.35 : 1);
  return out;
}
