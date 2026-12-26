import type { JSX } from 'react';
import { el } from '../i18n/el.ts';

/** Smaller on phones, where the form under it matters more. */
export function StreetSignTitle(): JSX.Element {
  return (
    <h1 className="enamel-plate w-full px-6 pt-4 pb-4 text-center font-display leading-none font-extrabold pointer-coarse:py-2.5">
      <span className="block text-lg tracking-[0.3em] pointer-coarse:text-xs">{el.signTop}</span>
      <span className="block text-[clamp(3.2rem,16vw,4.5rem)] leading-[0.86] tracking-tight pointer-coarse:text-5xl pointer-coarse:leading-[0.86]">
        {el.brand}
      </span>
      <span className="mt-2 block text-xl tracking-wide pointer-coarse:mt-1 pointer-coarse:text-sm">
        {el.signBottom}
      </span>
    </h1>
  );
}
