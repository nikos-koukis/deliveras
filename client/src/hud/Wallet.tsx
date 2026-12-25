import { formatEuros } from '@deliveras/shared';
import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { useGame } from '../state/game-store.ts';

export function Wallet(): JSX.Element {
  const walletCents = useGame((state) => state.walletCents);
  const deliveries = useGame((state) => state.deliveries);
  const online = useGame((state) => Object.keys(state.others).length + 1);

  return (
    <dl className="absolute top-4 right-4 min-w-40 rounded-md bg-paper px-4 py-3 text-sm shadow-lg max-sm:top-22">
      <div className="flex items-baseline justify-between gap-4">
        <dt className="text-ink-soft">{el.wallet}</dt>
        <dd className="font-display text-4xl leading-none font-extrabold tabular-nums">{formatEuros(walletCents)}</dd>
      </div>
      <div className="mt-2 flex justify-between gap-4 border-t border-dashed border-ink/25 pt-2">
        <dt className="text-ink-soft">{el.deliveries}</dt>
        <dd className="font-semibold tabular-nums">{deliveries}</dd>
      </div>
      <div className="mt-0.5 flex justify-between gap-4">
        <dt className="text-ink-soft">{el.online}</dt>
        <dd className="font-semibold tabular-nums">{online}</dd>
      </div>
    </dl>
  );
}
