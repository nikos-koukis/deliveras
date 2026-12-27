import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { isDeviceSlow, isLineSlow, useSmoothness } from '../state/smoothness.ts';

/** Two lines for the panel of the wallet. The number that spoils the ride turns red. */
export function SmoothnessRows(): JSX.Element {
  const now = useSmoothness();
  const rows = [
    { label: el.frames, value: now.frames ?? '–', isBad: isDeviceSlow(now) },
    { label: el.delay, value: el.delayMs(now.delay), isBad: isLineSlow(now) },
  ];
  return (
    <>
      {rows.map(({ label, value, isBad }) => (
        <div key={label} className="mt-0.5 flex justify-between gap-4 max-sm:hidden pointer-coarse:hidden">
          <dt className="text-ink-soft">{label}</dt>
          <dd className={`font-semibold tabular-nums ${isBad ? 'text-bad' : ''}`}>{value}</dd>
        </div>
      ))}
    </>
  );
}

/** The same on a phone, next to the number of riders. The narrowest ones need the room for the order. */
export function SmoothnessPill(): JSX.Element {
  const now = useSmoothness();
  const parts = [
    { text: el.framesShort(now.frames), isBad: isDeviceSlow(now) },
    { text: el.delayMs(now.delay), isBad: isLineSlow(now) },
  ];
  return (
    <p className="flex overflow-hidden rounded bg-ink/70 tabular-nums max-[21rem]:hidden">
      {parts.map(({ text, isBad }, index) => (
        <span key={index} className={`py-1 ${index === 0 ? 'pr-1 pl-2' : 'pr-2 pl-1'} ${isBad ? 'bg-bad' : ''}`}>
          {text}
        </span>
      ))}
    </p>
  );
}
