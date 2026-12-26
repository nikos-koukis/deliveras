import { clamp, MAX_SPEED } from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useRef } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { Phase, useGame } from '../state/game-store.ts';
import { live } from '../state/live.ts';
import { easing, fitViewAngle, lerpAngle } from './math.ts';

const CHASE = { back: 6.4, up: 3.1, lookAhead: 5, lookUp: 1.7, minBack: 1.6 } as const;
const ORBIT = { radius: 95, height: 52, speed: 0.035 } as const;
const FOV = { base: 58, boost: 9, leastAcross: 48 } as const;
/** Seconds the camera takes to fly down from the overview to the scooter. */
const SWOOP = 1.8;

const prefersReducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const easeInOut = (t: number): number => t * t * (3 - 2 * t);

/** Slow overview of Plateia Georgiou on the landing page, then a chase camera behind the scooter. */
export function CameraRig(): null {
  const { world, rapier } = useRapier();
  const isRiding = useGame((state) => state.phase === Phase.Riding);
  const orbitAngle = useRef(0.9);
  const swoop = useRef(0);
  const heading = useRef<number | null>(null);
  const back = useRef<number>(CHASE.back);
  const vectors = useRef({ from: new Vector3(), look: new Vector3(), chase: new Vector3(), chaseLook: new Vector3() });

  useFrame(({ camera }, delta) => {
    const { from, look, chase, chaseLook } = vectors.current;
    const isCalm = prefersReducedMotion.matches;
    if (!isCalm) orbitAngle.current += delta * ORBIT.speed;
    from.set(Math.sin(orbitAngle.current) * ORBIT.radius, ORBIT.height, Math.cos(orbitAngle.current) * ORBIT.radius);
    look.set(0, 4, 0);

    if (isRiding) {
      swoop.current = isCalm ? 1 : Math.min(1, swoop.current + delta / SWOOP);
      const { x, z, rotY, speed } = live.me;
      heading.current ??= rotY;
      heading.current = lerpAngle(heading.current, rotY, easing(5.5, delta));
      const [fx, fz] = [-Math.sin(heading.current), -Math.cos(heading.current)];

      // Pull in when a building is in the way, so the camera never looks from inside a wall.
      const ray = new rapier.Ray({ x, y: 1.6, z }, { x: -fx, y: 0, z: -fz });
      const hit = world.castRay(ray, CHASE.back + 0.6, true, rapier.QueryFilterFlags.ONLY_FIXED);
      const room = hit ? Math.max(CHASE.minBack, hit.timeOfImpact - 0.6) : CHASE.back;
      back.current += (room - back.current) * easing(room < back.current ? 18 : 3, delta);

      chase.set(x - fx * back.current, CHASE.up, z - fz * back.current);
      chaseLook.set(x + fx * CHASE.lookAhead, CHASE.lookUp, z + fz * CHASE.lookAhead);
      const t = easeInOut(swoop.current);
      from.lerp(chase, t);
      look.lerp(chaseLook, t);

      if (camera instanceof PerspectiveCamera) {
        const boost = isCalm ? 0 : FOV.boost * clamp(speed / MAX_SPEED, 0, 1);
        const fov = fitViewAngle(FOV.base + boost, camera.aspect, FOV.leastAcross);
        camera.fov += (fov - camera.fov) * (isCalm ? 1 : easing(4, delta));
        camera.updateProjectionMatrix();
      }
    } else {
      swoop.current = 0;
      heading.current = null;
    }
    camera.position.copy(from);
    camera.lookAt(look);
  });

  return null;
}
