import { useFrame } from '@react-three/fiber';
import { useRef, type JSX } from 'react';
import type { Group } from 'three';
import { clamp, MAX_SPEED } from '@deliveras/shared';
import { useGame, type RiderInfo } from '../../state/game-store.ts';
import { live, type SeenPose } from '../../state/live.ts';
import { easing, lerpAngle, wrapAngle } from '../math.ts';
import { remember, spanAt } from '../timeline.ts';
import { groundHeight, type RoadField } from '../world/road-field.ts';
import { HornRing } from './HornRing.tsx';
import { RiderLabel } from './RiderLabel.tsx';
import { HANDLING } from './scooter-motion.ts';
import { Scooter } from './Scooter.tsx';

/** Riders are drawn this far in the past, so there is nearly always a newer report to move towards. */
const DELAY_MS = 150;
/** Evens out reports that come a little early or late. */
const FOLLOW_RATE = 18;
/** Further than this is a respawn or a correction: jump instead of gliding through buildings. */
const SNAP_DISTANCE = 25;

function RemoteRider({ rider, field }: { rider: RiderInfo; field: RoadField }): JSX.Element {
  const root = useRef<Group>(null);
  const body = useRef<Group>(null);
  const isPlaced = useRef(false);
  const reports = useRef<readonly SeenPose[]>([]);

  useFrame((_, delta) => {
    const target = live.others.get(rider.id);
    if (!root.current || !body.current || !target) return;
    const { position, rotation } = root.current;
    const isFar = Math.hypot(target.x - position.x, target.z - position.z) > SNAP_DISTANCE;
    if (!isPlaced.current || isFar) {
      position.set(target.x, groundHeight(field, target.x, target.z), target.z);
      rotation.y = target.rotY;
      isPlaced.current = true;
      reports.current = [target];
      return;
    }
    const last = reports.current.at(-1);
    // Now and then the server repeats a pose before the next one reaches it. That is not a stop.
    const isNew = !last || last.x !== target.x || last.z !== target.z || last.rotY !== target.rotY;
    if (isNew) reports.current = remember(reports.current, target);
    const { from, to, share } = spanAt(reports.current, performance.now() - DELAY_MS) ?? {
      from: target,
      to: target,
      share: 1,
    };
    const t = easing(FOLLOW_RATE, delta);
    position.x += (from.x + (to.x - from.x) * share - position.x) * t;
    position.z += (from.z + (to.z - from.z) * share - position.z) * t;
    position.y += (groundHeight(field, position.x, position.z) - position.y) * easing(20, delta);
    const turn = wrapAngle(target.rotY - rotation.y);
    rotation.y = lerpAngle(rotation.y, lerpAngle(from.rotY, to.rotY, share), t);
    // Lean is not synced: it follows from how hard the rider is turning at this speed.
    const lean = clamp(turn * 2.2, -1, 1) * HANDLING.maxLean * clamp(target.speed / MAX_SPEED, 0, 1);
    body.current.rotation.z += (lean - body.current.rotation.z) * easing(8, delta);
  });

  return (
    <group ref={root}>
      <group ref={body}>
        <Scooter color={rider.color} pose={() => live.others.get(rider.id)} />
      </group>
      <HornRing riderId={rider.id} />
      <RiderLabel riderId={rider.id} nickname={rider.nickname} />
    </group>
  );
}

export function RemoteRiders({ field }: { field: RoadField }): JSX.Element {
  const riders = useGame((state) => state.others);
  return (
    <>
      {Object.values(riders).map((rider) => (
        <RemoteRider key={rider.id} rider={rider} field={field} />
      ))}
    </>
  );
}
