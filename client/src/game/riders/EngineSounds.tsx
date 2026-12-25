import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { IDLING, mixFor, runEngine, type Engine } from '../../audio/engine.ts';
import { startEngine, type EngineVoice } from '../../audio/sounds.ts';
import { driveInput } from '../../input/controls.ts';
import { live, type LivePose } from '../../state/live.ts';
import { easing } from '../math.ts';

/** Only the nearest riders are heard, and from less far than the horn (metres). */
const OTHERS = { most: 4, reach: 60 } as const;
/** Seconds between two changes of the sound. It glides from one to the next. */
const STEP = 1 / 30;
const ME = 'me';

interface Running {
  voice: EngineVoice;
  engine: Engine;
  /** Follows the speed with a delay, which tells whether a rider is slowing down. */
  lateSpeed: number;
}

const hasGas = (speed: number): boolean => {
  const { forward, back, brake } = driveInput;
  return !brake && forward !== back && (forward || speed <= 0);
};

/** The engines of the rider and of the scooters nearby. Draws nothing. */
export function EngineSounds(): null {
  const running = useRef(new Map<string, Running>());
  const sinceStep = useRef(0);

  useEffect(() => {
    const engines = running.current;
    const stopAll = (): void => {
      for (const { voice } of engines.values()) voice.stop();
      engines.clear();
    };
    // Nothing moves in a tab that is out of sight, so its engines would drone on. They start again with the next frame.
    const onVisibility = (): void => {
      if (document.hidden) stopAll();
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      stopAll();
    };
  }, []);

  useFrame((_, delta) => {
    sinceStep.current += delta;
    if (sinceStep.current < STEP) return;
    const dt = sinceStep.current;
    sinceStep.current = 0;

    const heard: Array<{ id: string; pose: LivePose; distance: number }> = [];
    for (const [id, pose] of live.others) {
      const distance = Math.hypot(pose.x - live.me.x, pose.z - live.me.z);
      if (distance < OTHERS.reach) heard.push({ id, pose, distance });
    }
    heard.sort((a, b) => a.distance - b.distance).splice(OTHERS.most);
    heard.push({ id: ME, pose: live.me, distance: 0 });

    const engines = running.current;
    for (const [id, { voice }] of engines) {
      if (heard.some((rider) => rider.id === id)) continue;
      voice.stop();
      engines.delete(id);
    }
    for (const { id, pose, distance } of heard) {
      let entry = engines.get(id);
      if (!entry) {
        const voice = startEngine();
        if (!voice) return;
        entry = { voice, engine: IDLING, lateSpeed: pose.speed };
        engines.set(id, entry);
      }
      // The server does not say who gives gas: somebody who rides and does not slow down.
      const isPulling = id === ME ? hasGas(pose.speed) : pose.speed > 0.5 && pose.speed > entry.lateSpeed - 0.2;
      entry.lateSpeed += (pose.speed - entry.lateSpeed) * easing(4, dt);
      entry.engine = runEngine(entry.engine, pose.speed, isPulling, dt);
      entry.voice.play(mixFor(entry.engine), 1 - distance / OTHERS.reach);
    }
  });

  return null;
}
