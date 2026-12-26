import { PROXIMITY_RADIUS } from '@deliveras/shared';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef, type JSX } from 'react';
import { SpeakingIcon } from '../../hud/Microphone.tsx';
import { live } from '../../state/live.ts';
import { useVoice } from '../../state/voice.ts';

/** Name tag above the scooter of another rider nearby. It turns green while they speak. */
export function RiderLabel({ riderId, nickname }: { riderId: string; nickname: string }): JSX.Element {
  const isSpeaking = useVoice((state) => state.speaking.includes(riderId));
  const box = useRef<HTMLDivElement>(null);

  useFrame(() => {
    const pose = live.others.get(riderId);
    if (!box.current || !pose) return;
    const isNear = Math.hypot(pose.x - live.me.x, pose.z - live.me.z) <= PROXIMITY_RADIUS;
    box.current.style.visibility = isNear ? 'visible' : 'hidden';
  });

  return (
    <Html position={[0, 2.35, 0]} zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
      <div
        ref={box}
        className={`flex -translate-x-1/2 -translate-y-full items-center gap-1.5 rounded font-semibold whitespace-nowrap text-white ${
          isSpeaking ? 'bg-good px-2.5 py-1 text-base shadow-lg' : 'bg-ink/75 px-1.5 py-0.5 text-xs'
        }`}
      >
        {isSpeaking && <SpeakingIcon />}
        {nickname}
      </div>
    </Html>
  );
}
