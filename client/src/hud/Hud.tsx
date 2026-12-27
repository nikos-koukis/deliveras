import { Suspense, useEffect, type JSX } from 'react';
import { el } from '../i18n/el.ts';
import { hasTouch } from '../input/touch.ts';
import { askDelay } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';
import { watchSmoothness } from '../state/smoothness.ts';
import { ActionPrompt } from './ActionPrompt.tsx';
import { Compass } from './Compass.tsx';
import { MicButton, Speakers } from './Microphone.tsx';
import { MuteButtons } from './MuteButtons.tsx';
import { Phone } from './Phone.tsx';
import { TouchControls } from './TouchControls.tsx';
import { Wallet } from './Wallet.tsx';

/**
 * Overlay for the ride. The container ignores the pointer; its panels take it back. It ends where the camera and
 * the round corners of a phone begin, so its panels are measured against it (cqw, cqh) and not against the screen.
 */
export function Hud(): JSX.Element {
  const isReconnecting = useGame((state) => state.isReconnecting);
  useEffect(() => watchSmoothness(askDelay), []);
  return (
    <div className="pointer-events-none absolute top-[env(safe-area-inset-top)] right-[env(safe-area-inset-right)] bottom-0 left-[env(safe-area-inset-left)] z-10 [container:hud/size] *:pointer-events-auto">
      <Compass />
      <Wallet />
      <MuteButtons />
      <Suspense fallback={null}>
        <Phone />
      </Suspense>
      {hasTouch ? (
        <TouchControls />
      ) : (
        <>
          <ActionPrompt />
          <div className="absolute bottom-4 left-4 flex flex-col items-start gap-2 max-md:bottom-7 max-sm:bottom-12">
            <Speakers />
            <MicButton />
          </div>
        </>
      )}
      {isReconnecting && (
        <p
          role="alert"
          className="absolute top-24 left-1/2 w-max max-w-[90vw] -translate-x-1/2 rounded bg-bad px-4 py-2 text-sm font-semibold text-white"
        >
          {el.reconnecting}
        </p>
      )}
    </div>
  );
}
