import { DEFAULT_SCOOTER_COLOR } from '@deliveras/shared';
import { PerformanceMonitor } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import { Suspense, use, useRef, useState, type JSX } from 'react';
import { ACESFilmicToneMapping } from 'three';
import { prepareAudio } from '../audio/sounds.ts';
import { el } from '../i18n/el.ts';
import { useGame } from '../state/game-store.ts';
import { finishLoading, LoadingStage, reportLoading, useLoading } from '../state/loading.ts';
import { useSettings } from '../state/settings.ts';
import { Daylight } from './atmosphere/Daylight.tsx';
import { CameraRig } from './CameraRig.tsx';
import { OrderZone } from './OrderZone.tsx';
import { Effects } from './Effects.tsx';
import { QUALITY_LEVELS } from './quality.ts';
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
import { loadSurfaces } from './world/surfaces.ts';
import { loadCity } from './world/world-data.ts';

/** Physics runs first, so the camera and labels always see this frame's positions. */
const PHYSICS_PRIORITY = -50;

/** Resolution is what the picture costs most, so it is what gives way when frames come late. */
const PIXEL_RATIO = { min: 1, step: 0.25 } as const;
/** After this many reductions the resolution no longer goes back up, so it cannot swing for ever. */
const MAX_REDUCTIONS = 3;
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

function City(): JSX.Element {
  // All downloads start before the first `use` waits for one of them.
  const [cityLoad, surfacesLoad, audioLoad] = [loadCity(), loadSurfaces(), prepareAudio()];
  const city = use(cityLoad);
  const surfaces = use(surfacesLoad);
  use(audioLoad);
  const level = useSettings((state) => QUALITY_LEVELS[state.quality]);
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
  const { maxPixelRatio, hasEffects } = useSettings((state) => QUALITY_LEVELS[state.quality]);
  const isReady = useLoading((state) => state.isReady);
  const [resolution, setResolution] = useState({ reduction: 0, timesReduced: 0 });
  const sharpest = Math.max(PIXEL_RATIO.min, Math.min(maxPixelRatio, devicePixelRatio));
  const reduce = (): void =>
    setResolution((now) =>
      now.reduction >= sharpest - PIXEL_RATIO.min
        ? now
        : { reduction: now.reduction + PIXEL_RATIO.step, timesReduced: now.timesReduced + 1 },
    );
  const restore = (): void =>
    setResolution((now) =>
      now.reduction === 0 || now.timesReduced >= MAX_REDUCTIONS
        ? now
        : { ...now, reduction: Math.max(0, now.reduction - PIXEL_RATIO.step) },
    );
  return (
    <div role="img" aria-label={el.canvasLabel} className="absolute inset-0">
      <Canvas
        shadows="percentage"
        dpr={Math.max(PIXEL_RATIO.min, sharpest - resolution.reduction)}
        camera={{ fov: 58, near: 0.3, far: 5_000, position: [75, 52, 60] }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', toneMapping: ACESFilmicToneMapping }}
      >
        <Suspense fallback={null}>
          <City />
        </Suspense>
        {hasEffects && <Effects />}
        {/* Loading is slow on every machine and says nothing about riding. */}
        {isReady && sharpest > PIXEL_RATIO.min && (
          <PerformanceMonitor bounds={frameRateBounds} onDecline={reduce} onIncline={restore} />
        )}
      </Canvas>
    </div>
  );
}
