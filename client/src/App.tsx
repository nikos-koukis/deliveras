import { Component, lazy, Suspense, useEffect, type JSX, type ReactNode } from 'react';
import { ClientMessage } from '@deliveras/shared';
import { loadCity } from './game/world/world-data.ts';
import { Credits } from './hud/Credits.tsx';
import { Hud } from './hud/Hud.tsx';
import { focusChat } from './hud/chat-focus.ts';
import { Landing } from './hud/Landing.tsx';
import { LoadingScreen } from './hud/LoadingScreen.tsx';
import { el } from './i18n/el.ts';
import { listenToKeyboard } from './input/controls.ts';
import { askWhoPlays, honk, interact, send } from './net/game-connection.ts';
import { Phase, useGame } from './state/game-store.ts';
import { countParts, LoadingStage, useLoading } from './state/loading.ts';
import { toggleSound } from './state/settings.ts';

const GameScene = lazy(() => countParts(LoadingStage.Engine, 1)(import('./game/GameScene.tsx')));

const hasWebgl = document.createElement('canvas').getContext('webgl2') !== null;
// Starts now instead of after the engine. When it fails, the scene that waits for it says so.
if (hasWebgl) loadCity().catch(() => undefined);
if (hasWebgl) void askWhoPlays();

function Notice({ children }: { children: ReactNode }): JSX.Element {
  return (
    <p
      role="status"
      className="absolute inset-x-0 top-6 mx-auto w-fit max-w-[90vw] rounded-lg bg-paper px-4 py-2 text-sm font-medium shadow-lg"
    >
      {children}
    </p>
  );
}

class SceneBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError(): { hasFailed: boolean } {
    return { hasFailed: true };
  }

  override componentDidCatch(): void {
    useLoading.setState({ hasFailed: true });
  }

  override render(): ReactNode {
    return this.state.hasFailed ? <Notice>{el.sceneError}</Notice> : this.props.children;
  }
}

function Scene(): JSX.Element {
  return (
    <SceneBoundary>
      <Suspense fallback={null}>
        <GameScene />
      </Suspense>
    </SceneBoundary>
  );
}

export function App(): JSX.Element {
  const isRiding = useGame((state) => state.phase === Phase.Riding);
  const isReady = useLoading((state) => state.isReady);

  useEffect(() => {
    if (!isRiding) return undefined;
    return listenToKeyboard({
      onInteract: interact,
      onHonk: honk,
      onMute: toggleSound,
      onShoutout: (index) => send(ClientMessage.Shoutout, { index }),
      onOpenChat: focusChat,
    });
  }, [isRiding]);

  return (
    // During the ride no gesture may scroll or zoom the page. The start form has to scroll on small screens.
    <main className={`relative h-full overflow-hidden ${isRiding ? 'touch-none' : ''}`}>
      {hasWebgl && <Scene />}
      {isRiding ? <Hud /> : isReady && <Landing />}
      <LoadingScreen hasWebgl={hasWebgl} />
      <Credits />
    </main>
  );
}
