import { PROXIMITY_RADIUS } from '@deliveras/shared';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, type JSX } from 'react';
import { useGame } from '../../state/game-store.ts';
import { live } from '../../state/live.ts';

interface RiderLabelProps {
  riderId: string;
  /** Left out for the local rider, who knows their own name. */
  nickname?: string;
}

/** Name tag and speech bubble above a scooter, only for riders within chat range. */
export function RiderLabel({ riderId, nickname }: RiderLabelProps): JSX.Element {
  const bubble = useGame((state) => state.bubbles[riderId]);
  const box = useRef<HTMLDivElement>(null);

  useFrame(() => {
    const pose = live.others.get(riderId);
    if (!box.current || !pose) return;
    const isNear = Math.hypot(pose.x - live.me.x, pose.z - live.me.z) <= PROXIMITY_RADIUS;
    box.current.style.visibility = isNear ? 'visible' : 'hidden';
  });

  return (
    <Html position={[0, 2.35, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
      <div ref={box} className="flex -translate-x-1/2 -translate-y-full flex-col items-center gap-1">
        {bubble && (
          <p
            key={bubble.id}
            className="animate-rise relative w-max max-w-56 rounded-xl bg-white px-3 py-1.5 text-center text-sm leading-snug font-medium text-ink shadow-lg after:absolute after:top-full after:left-1/2 after:-translate-x-1/2 after:border-x-6 after:border-t-6 after:border-x-transparent after:border-t-white"
          >
            {bubble.text}
          </p>
        )}
        {nickname && (
          <p className="rounded bg-ink/75 px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white">
            {nickname}
          </p>
        )}
      </div>
    </Html>
  );
}
