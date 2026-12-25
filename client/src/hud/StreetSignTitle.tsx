import type { JSX } from 'react';
import { el } from '../i18n/el.ts';

export function StreetSignTitle(): JSX.Element {
  return (
    <h1 className="enamel-plate w-full px-6 pt-4 pb-4 text-center font-display leading-none font-extrabold">
      <span className="block text-lg tracking-[0.3em]">{el.signTop}</span>
      <span className="block text-[clamp(3.2rem,16vw,4.5rem)] leading-[0.86] tracking-tight">{el.brand}</span>
      <span className="mt-2 block text-xl tracking-wide">{el.signBottom}</span>
    </h1>
  );
}
