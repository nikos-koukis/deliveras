import { OrderStatus } from '@deliveras/shared';
import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { useGame } from '../state/game-store.ts';

export function ActionPrompt(): JSX.Element | null {
  const prompt = useGame(({ order, isInZone }) => {
    if (!isInZone) return null;
    if (order.status === OrderStatus.HeadingToShop) return el.promptPickup;
    return order.status === OrderStatus.HeadingToHouse ? el.promptDropoff : null;
  });
  if (!prompt) return null;
  return (
    <p
      role="status"
      className="animate-rise absolute bottom-[22%] left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-md bg-ink/85 px-4 py-2.5 text-lg font-semibold text-white shadow-lg"
    >
      <kbd className="rounded bg-orange px-3 pt-1.5 pb-1 font-display text-3xl leading-none font-extrabold text-ink">
        E
      </kbd>
      {prompt}
    </p>
  );
}
