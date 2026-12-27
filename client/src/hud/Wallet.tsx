import { formatEuros } from '@deliveras/shared';
import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { useGame } from '../state/game-store.ts';
import { SmoothnessRows } from './Smoothness.tsx';

export function Wallet(): JSX.Element {
  const walletCents = useGame((state) => state.walletCents);
  const deliveries = useGame((state) => state.deliveries);
  const online = useGame((state) => Object.keys(state.others).length + 1);

  return (
    <dl className="absolute top-4 right-4 min-w-40 rounded-md bg-paper px-4 py-3 text-sm shadow-lg max-sm:top-22 pointer-coarse:top-2 pointer-coarse:right-2 pointer-coarse:flex pointer-coarse:h-11 pointer-coarse:min-w-0 pointer-coarse:items-center pointer-coarse:px-2 pointer-coarse:py-0 pointer-coarse:landscape:right-auto pointer-coarse:landscape:left-28">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-ink-soft pointer-coarse:sr-only">{el.wallet}</dt>
        <dd className="font-display text-4xl leading-none font-extrabold tabular-nums pointer-coarse:text-2xl pointer-coarse:leading-none">
          {formatEuros(walletCents)}
        </dd>
      </div>
      <div className="mt-2 flex justify-between gap-4 border-t border-dashed border-ink/25 pt-2 pointer-coarse:hidden">
        <dt className="text-ink-soft">{el.deliveries}</dt>
        <dd className="font-semibold tabular-nums">{deliveries}</dd>
      </div>
      <div className="mt-0.5 flex justify-between gap-4 pointer-coarse:hidden">
        <dt className="text-ink-soft">{el.online}</dt>
        <dd className="font-semibold tabular-nums">{online}</dd>
      </div>
      <SmoothnessRows />
    </dl>
  );
}
