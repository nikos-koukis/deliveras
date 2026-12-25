import { ClientMessage, ORDER_TUNING, RIDER_RADIUS, SYNC_RATE_HZ, type Pose } from '@deliveras/shared';
import { useFrame } from '@react-three/fiber';
import {
  BallCollider,
  RigidBody,
  useAfterPhysicsStep,
  useBeforePhysicsStep,
  type RapierRigidBody,
} from '@react-three/rapier';
import { useRef, type JSX } from 'react';
import { Quaternion, Vector3, type Group } from 'three';
import { playCrash } from '../../audio/sounds.ts';
import { driveInput } from '../../input/controls.ts';
import { send } from '../../net/game-connection.ts';
import type { RiderInfo } from '../../state/game-store.ts';
import { live } from '../../state/live.ts';
import { easing, toRotation } from '../math.ts';
import { groundHeight, type RoadField } from '../world/road-field.ts';
import { HornRing } from './HornRing.tsx';
import { RiderLabel } from './RiderLabel.tsx';
import { forwardSpeed, stepScooter, type ScooterMotion } from './scooter-motion.ts';
import { Scooter } from './Scooter.tsx';

/** After the physics step (-50), before the camera and everything else (0). */
const AFTER_PHYSICS = -40;
const SEND_INTERVAL = 1 / SYNC_RATE_HZ;

/** The player's scooter: arcade handling on top of a Rapier body that only slides on the ground. */
export function LocalRider({ rider, spawn, field }: { rider: RiderInfo; spawn: Pose; field: RoadField }): JSX.Element {
  const body = useRef<RapierRigidBody>(null);
  const root = useRef<Group>(null);
  const model = useRef<Group>(null);
  const motion = useRef<ScooterMotion>({ heading: spawn.rotY, velocityX: 0, velocityZ: 0, lean: 0 });
  const lastCrashAt = useRef(-Infinity);
  const sinceSend = useRef(0);
  const lastSent = useRef<Pose | null>(null);
  const drawn = useRef({ at: new Vector3(), facing: new Quaternion() });

  useBeforePhysicsStep((world) => {
    if (!body.current) return;
    if (live.correction) {
      const { x, z, rotY } = live.correction;
      live.correction = null;
      body.current.setTranslation({ x, y: RIDER_RADIUS, z }, true);
      motion.current = { heading: rotY, velocityX: 0, velocityZ: 0, lean: 0 };
    }
    motion.current = stepScooter(motion.current, driveInput, world.timestep);
    body.current.setLinvel({ x: motion.current.velocityX, y: 0, z: motion.current.velocityZ }, true);
    body.current.setRotation(toRotation(motion.current.heading), true);
  });

  useAfterPhysicsStep(() => {
    if (!body.current) return;
    // Whatever speed the solver took away, a wall took it.
    const actual = body.current.linvel();
    const { velocityX, velocityZ } = motion.current;
    const impact = Math.hypot(velocityX - actual.x, velocityZ - actual.z);
    motion.current = { ...motion.current, velocityX: actual.x, velocityZ: actual.z };

    const now = performance.now();
    if (impact >= ORDER_TUNING.minCrashImpact && now - lastCrashAt.current > ORDER_TUNING.crashCooldownMs) {
      lastCrashAt.current = now;
      playCrash(impact);
      send(ClientMessage.Crash, { impact });
    }
    live.me.speed = forwardSpeed(motion.current);
  });

  // Physics moves in steps of 1/60 s; screens may be faster. Everything that follows the rider
  // has to use the pose drawn between two steps, or the scooter shakes against the camera.
  useFrame(() => {
    if (!root.current) return;
    const { x, z } = root.current.getWorldPosition(drawn.current.at);
    const facing = root.current.getWorldQuaternion(drawn.current.facing);
    live.me.x = x;
    live.me.z = z;
    live.me.rotY = 2 * Math.atan2(facing.y, facing.w);
  }, AFTER_PHYSICS);

  useFrame((_, delta) => {
    if (model.current) {
      const t = easing(22, delta);
      model.current.rotation.z += (motion.current.lean - model.current.rotation.z) * t;
      model.current.position.y += (groundHeight(field, live.me.x, live.me.z) - model.current.position.y) * t;
    }
    sinceSend.current += delta;
    if (sinceSend.current < SEND_INTERVAL) return;
    // Carry the remainder over: resetting to 0 would drop below 15 Hz on most displays.
    sinceSend.current %= SEND_INTERVAL;
    const { x, z, rotY, speed } = live.me;
    const last = lastSent.current;
    if (last && last.x === x && last.z === z && last.rotY === rotY) return;
    lastSent.current = { x, z, rotY };
    send(ClientMessage.Move, { x, z, rotY, speed });
  });

  return (
    <RigidBody
      ref={body}
      position={[spawn.x, RIDER_RADIUS, spawn.z]}
      rotation={[0, spawn.rotY, 0]}
      colliders={false}
      gravityScale={0}
      lockRotations
      enabledTranslations={[true, false, true]}
      canSleep={false}
      ccd
    >
      <BallCollider args={[RIDER_RADIUS]} friction={0} restitution={0} />
      <group ref={root} position-y={-RIDER_RADIUS}>
        <group ref={model}>
          <Scooter color={rider.color} pose={() => live.me} />
        </group>
        <HornRing riderId={rider.id} />
        <RiderLabel riderId={rider.id} />
      </group>
    </RigidBody>
  );
}
