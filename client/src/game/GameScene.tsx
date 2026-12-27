import { DEFAULT_SCOOTER_COLOR } from '@deliveras/shared';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { Suspense, use, useDeferredValue, useEffect, useRef, useState, type JSX } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { prepareAudio } from '../audio/sounds.ts';
import { el } from '../i18n/el.ts';
import { Phase, useGame } from '../state/game-store.ts';
import { finishLoading, LoadingStage, reportLoading, useLoading } from '../state/loading.ts';
import { Quality, useSettings } from '../state/settings.ts';
import { Daylight } from './atmosphere/Daylight.tsx';
import { CameraRig } from './CameraRig.tsx';
import { OrderZone } from './OrderZone.tsx';
import { Effects } from './Effects.tsx';
import { QUALITY_LEVELS, type QualityLevel } from './quality.ts';
import { FULL_RESOLUTION, lowerResolution, raiseResolution, type Resolution } from './resolution.ts';
import { isFastScreen } from './screen-rate.ts';
import { NOTHING_DRAWN, settle, settledShare } from './settling.ts';
import { EngineSounds } from './riders/EngineSounds.tsx';
import { Headlight } from './riders/Headlight.tsx';
import { LocalRider } from './riders/LocalRider.tsx';
import { RemoteRiders } from './riders/RemoteRiders.tsx';
import { Scooter } from './riders/Scooter.tsx';
import { World } from './world/World.tsx';
import { CarColliders } from './traffic/CarColliders.tsx';
import { Cars } from './traffic/Cars.tsx';
import { loadSurfaces, sharpenSurfaces } from './world/surfaces.ts';
import { loadCity } from './world/world-data.ts';

/** Physics runs first, so the camera and labels always see this frame's positions. */
const PHYSICS_PRIORITY = -50;

/** Lowers the resolution under the first frame rate and raises it above the second. */
const frameRateBounds = (): [lower: number, upper: number] => (isFastScreen() ? [75, 110] : [50, 58]);

/**
 * Draws a scooter in the square behind the loading screen, so that the first real one does not
 * make the picture stop. It stays, out of sight: three.js forgets shaders that nothing uses.
 */
function Rehearsal(): JSX.Element {
  const isReady = useLoading((state) => state.isReady);
  const settling = useRef(NOTHING_DRAWN);
  useFrame((_, delta) => {
    if (settledShare(settling.current) === 1) return;
    settling.current = settle(settling.current, delta);
    const share = settledShare(settling.current);
    if (share === 1) finishLoading();
    // Half of the work is done once there is something to draw.
    else reportLoading(LoadingStage.Picture, 0.5 + share / 2);
  });
  return (
    <group visible={!isReady}>
      <Scooter color={DEFAULT_SCOOTER_COLOR} pose={() => undefined} />
    </group>
  );
}

function City({ level }: { level: QualityLevel }): JSX.Element {
  // All downloads start before the first `use` waits for one of them.
  const [cityLoad, surfacesLoad, audioLoad] = [loadCity(), loadSurfaces(), prepareAudio()];
  const city = use(cityLoad);
  const surfaces = use(surfacesLoad);
  use(audioLoad);
  const me = useGame((state) => state.me);
  const spawn = useGame((state) => state.spawn);
  return (
    <Physics gravity={[0, 0, 0]} updatePriority={PHYSICS_PRIORITY}>
      <Daylight world={city.world} level={level} />
      <World city={city} surfaces={surfaces} />
      <CameraRig />
      {me && spawn && <LocalRider key={me.id} rider={me} spawn={spawn} field={city.field} />}
      <RemoteRiders field={city.field} />
      {me && <EngineSounds />}
      <Headlight />
      <Cars parked={city.world.cars} />
      <CarColliders />
      <OrderZone anchors={city.world.anchors} />
      <Rehearsal />
    </Physics>
  );
}

/** Full-screen 3D Patras. Loaded lazily: three.js and Rapier are most of the bundle. */
export default function GameScene(): JSX.Element {
  // Changing the level takes a moment of hard work. The button must show the choice before that starts.
  const quality = useDeferredValue(useSettings((state) => state.quality));
  const isReady = useLoading((state) => state.isReady);
  const isRiding = useGame((state) => state.phase === Phase.Riding);
  const level = QUALITY_LEVELS[quality];
  const sharpest = Math.max(1, Math.min(level.maxPixelRatio, devicePixelRatio));
  const room = Math.max(0, sharpest - level.minPixelRatio);

  useEffect(() => {
    if (quality === Quality.High) void sharpenSurfaces();
  }, [quality]);

  // The view over the whole city is heavier than any street. What it cost says nothing about the ride,
  // and what one level cost says nothing about the other, so each of them starts sharp.
  const occasion = `${quality}-${isRiding ? 'ride' : 'overview'}`;
  const [settled, setSettled] = useState({ occasion, resolution: FULL_RESOLUTION });
  const resolution = settled.occasion === occasion ? settled.resolution : FULL_RESOLUTION;
  const change = (step: (now: Resolution) => Resolution): void =>
    setSettled((now) => ({
      occasion,
      resolution: step(now.occasion === occasion ? now.resolution : FULL_RESOLUTION),
    }));
  return (
    <div role="img" aria-label={el.canvasLabel} className="absolute inset-0">
      <Canvas
        shadows="percentage"
        dpr={sharpest - resolution.reduction}
        camera={{ fov: 58, near: 0.3, far: 5_000, position: [75, 52, 60] }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping }}
      >
        <Suspense fallback={null}>
          <City level={level} />
        </Suspense>
        {level.hasEffects && <Effects />}
        {/* Loading is slow on every machine and says nothing about riding. */}
        {isReady && room > 0 && (
          <PerformanceMonitor
            key={occasion}
            bounds={frameRateBounds}
            onDecline={() => change((now) => lowerResolution(now, room))}
            onIncline={() => change(raiseResolution)}
          />
        )}
      </Canvas>
    </div>
  );
}
