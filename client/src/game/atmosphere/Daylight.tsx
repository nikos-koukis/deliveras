import type { WorldData } from '@deliveras/shared';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, type JSX } from 'react';
import {
  Color,
  Fog,
  Mesh,
  PMREMGenerator,
  Scene,
  SphereGeometry,
  Vector3,
  type DirectionalLight,
  type ShaderMaterial,
  type WebGLRenderTarget,
} from 'three';
import { cityHour } from '../../state/city-time.ts';
import { Phase, useGame } from '../../state/game-store.ts';
import { live } from '../../state/live.ts';
import type { QualityLevel } from '../quality.ts';
import { cityUniforms } from './city-material.ts';
import { createLampMap } from './lamp-map.ts';
import { createSkyMaterial } from './sky-material.ts';
import { createSkyLook, setSkyLook, type SkyLook } from './sky-look.ts';

const LIGHT_DISTANCE = 260;
/** Reflections are captured again after the sun has moved this much (cosine of about 1°). */
const RECAPTURE_COS = 0.99985;
const HAZE = { near: 90, far: 1_500 } as const;
const OVERVIEW_REACH = 150;
const SHADE_WARMTH = 0.45;
/** Sunny walls and streets light up the shade across from them. Without it shade is as blue as the sky. */
const BOUNCE = new Color(1.5, 1.24, 0.98);
const NO_BOUNCE = new Color(1, 1, 1);

function applySky({ uniforms }: ShaderMaterial, look: SkyLook, time: number): void {
  uniforms['uZenith']!.value.copy(look.zenith);
  uniforms['uHorizon']!.value.copy(look.horizon);
  uniforms['uSun']!.value.copy(look.sunDirection);
  uniforms['uMoon']!.value.copy(look.lightDirection);
  uniforms['uSunColor']!.value.copy(look.lightColor);
  uniforms['uNight']!.value = look.night;
  uniforms['uTime']!.value = time;
}

/** Moves the sun and the moon, and keeps sky, reflections, haze and lamps in step with the city clock. */
export function Daylight({ world, level }: { world: WorldData; level: QualityLevel }): JSX.Element {
  const gl = useThree((state) => state.gl);
  const get = useThree((state) => state.get);
  const isRiding = useGame((state) => state.phase === Phase.Riding);
  const reach = isRiding ? level.shadowReach : OVERVIEW_REACH;
  const light = useRef<DirectionalLight>(null);

  const sky = useMemo(() => {
    const [visible, captured] = [createSkyMaterial(), createSkyMaterial()];
    captured.uniforms['uDisc']!.value = 0;
    const dome = new SphereGeometry(1, 48, 24);
    const captureScene = new Scene();
    captureScene.add(new Mesh(dome, captured));
    return { visible, captured, dome, captureScene };
  }, []);
  const state = useRef({
    look: createSkyLook(),
    capturedSun: new Vector3(),
    capture: null as WebGLRenderTarget | null,
  });

  useEffect(() => {
    const lampMap = createLampMap(world);
    cityUniforms.uLampMap.value = lampMap.texture;
    cityUniforms.uLampArea.value.copy(lampMap.area);
    return () => lampMap.texture.dispose();
  }, [world]);

  const generator = useMemo(() => new PMREMGenerator(gl), [gl]);
  useEffect(() => {
    const current = state.current;
    return () => {
      get().scene.environment = null;
      current.capture?.dispose();
      current.capture = null;
      current.capturedSun.set(0, 0, 0);
    };
  }, [get]);

  useFrame(({ clock, gl: renderer, scene }) => {
    const current = state.current;
    const look = setSkyLook(current.look, cityHour());
    const time = clock.elapsedTime;
    applySky(sky.visible, look, time);
    renderer.toneMappingExposure = look.exposure;
    if (scene.fog instanceof Fog) scene.fog.color.copy(look.horizon);

    cityUniforms.uNight.value = look.night;
    cityUniforms.uTime.value = time;
    cityUniforms.uLitHomes.value = look.litHomes;
    cityUniforms.uLitShops.value = look.litShops;
    cityUniforms.uLight.value.copy(look.lightDirection);
    cityUniforms.uHaze.value.copy(look.horizon);
    cityUniforms.uShade.value.copy(BOUNCE).lerp(NO_BOUNCE, look.night);
    cityUniforms.uSkyGlow.value.copy(look.horizon).lerp(look.zenith, 0.4);

    if (!current.capture || look.sunDirection.dot(current.capturedSun) < RECAPTURE_COS) {
      applySky(sky.captured, look, time);
      // Walls and streets bounce sunlight about, so real shade is less blue than the sky above it.
      sky.captured.uniforms['uZenith']!.value.lerp(look.horizon, SHADE_WARMTH);
      const next = generator.fromScene(sky.captureScene, 0, 0.1, 10);
      scene.environment = next.texture;
      current.capture?.dispose();
      current.capture = next;
      current.capturedSun.copy(look.sunDirection);
    }

    if (!light.current) return;
    // Moving in whole texels stops shadow edges from shimmering while riding.
    const texel = (reach * 2) / level.shadowMap;
    const x = isRiding ? Math.round(live.me.x / texel) * texel : 0;
    const z = isRiding ? Math.round(live.me.z / texel) * texel : 0;
    light.current.color.copy(look.lightColor);
    light.current.intensity = look.lightIntensity;
    light.current.position.set(x, 0, z).addScaledVector(look.lightDirection, LIGHT_DISTANCE);
    light.current.target.position.set(x, 0, z);
    light.current.target.updateMatrixWorld();
  });

  return (
    <>
      <fog attach="fog" args={['#ffffff', HAZE.near, HAZE.far]} />
      <mesh geometry={sky.dome} material={sky.visible} frustumCulled={false} renderOrder={-1} />
      <directionalLight
        key={`${reach}:${level.shadowMap}`}
        ref={light}
        castShadow
        shadow-mapSize={[level.shadowMap, level.shadowMap]}
        shadow-camera-left={-reach}
        shadow-camera-right={reach}
        shadow-camera-top={reach}
        shadow-camera-bottom={-reach}
        shadow-camera-near={1}
        shadow-camera-far={LIGHT_DISTANCE * 2}
        shadow-bias={-0.0004}
        shadow-normalBias={0.06}
      />
    </>
  );
}
