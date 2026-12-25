import { CAR_SIZE, type CarPose } from '@deliveras/shared';
import { useBeforePhysicsStep, useRapier, type RapierRigidBody } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import { cityNow } from '../../state/city-time.ts';
import { live } from '../../state/live.ts';
import { toRotation } from '../math.ts';
import { carAt, carCount } from './traffic-view.ts';

/** Only cars this close can be hit within the next step. */
const REACH = 26;
const SLOTS = 12;
/** Unused bodies wait far below the street. */
const PARKED_Y = -50;

/** Gives the moving cars around the rider solid bodies. The server moves them; nothing here can push them. */
export function CarColliders(): null {
  const { world, rapier } = useRapier();
  /** Bodies in use, by car, and the ones left over. */
  const used = useRef(new Map<number, RapierRigidBody>());
  const spare = useRef<RapierRigidBody[]>([]);
  const pose = useRef<CarPose>({ x: 0, z: 0, rotY: 0, speed: 0, isBraking: false });

  useEffect(() => {
    const { ColliderDesc, RigidBodyDesc } = rapier;
    const created = Array.from({ length: SLOTS }, () => {
      const body = world.createRigidBody(RigidBodyDesc.kinematicPositionBased().setTranslation(0, PARKED_Y, 0));
      world.createCollider(
        ColliderDesc.cuboid(CAR_SIZE.width / 2, CAR_SIZE.height / 2, CAR_SIZE.length / 2)
          .setFriction(0)
          .setRestitution(0),
        body,
      );
      return body;
    });
    const inUse = used.current;
    spare.current = [...created];
    return () => {
      inUse.clear();
      spare.current = [];
      // When <Physics> unmounts it frees its world first; removing a freed body panics the WebAssembly.
      for (const body of created) if (world.getRigidBody(body.handle)) world.removeRigidBody(body);
    };
  }, [rapier, world]);

  useBeforePhysicsStep(() => {
    const now = cityNow();
    const waiting = new Map<number, CarPose>();
    for (let index = 0; index < carCount(); index += 1) {
      const at = carAt(index, now, pose.current);
      if (at && Math.hypot(at.x - live.me.x, at.z - live.me.z) < REACH) waiting.set(index, { ...at });
    }
    for (const [car, body] of used.current) {
      const at = waiting.get(car);
      if (at) {
        waiting.delete(car);
        body.setNextKinematicTranslation({ x: at.x, y: CAR_SIZE.height / 2, z: at.z });
        body.setNextKinematicRotation(toRotation(at.rotY));
      } else {
        used.current.delete(car);
        body.setTranslation({ x: 0, y: PARKED_Y, z: 0 }, false);
        spare.current.push(body);
      }
    }
    for (const [car, at] of waiting) {
      const body = spare.current.pop();
      if (!body) break;
      used.current.set(car, body);
      // Appears in place: sliding there from below would sweep through the rider.
      body.setTranslation({ x: at.x, y: CAR_SIZE.height / 2, z: at.z }, true);
      body.setRotation(toRotation(at.rotY), true);
    }
  });

  return null;
}
