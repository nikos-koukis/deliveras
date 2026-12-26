import type { JSX } from 'react';
import { el } from '../i18n/el.ts';

const CREDITS = [
  { href: 'https://www.openstreetmap.org/copyright', text: el.mapCredit },
  { href: 'https://freesound.org/people/Silbad/sounds/414264/', text: el.hornCredit },
  { href: 'https://freesound.org/people/BockelSound/sounds/488695/', text: el.engineCredit },
  { href: 'https://creativecommons.org/licenses/by/4.0/', text: el.soundLicence },
];

/** The licences of the map, the horn and the engine ask for these. */
export function CreditLinks({ className }: { className: string }): JSX.Element {
  return (
    <p className={`flex gap-x-2 text-[0.6875rem] ${className}`}>
      {CREDITS.map(({ href, text }) => (
        <a key={href} href={href} target="_blank" rel="noreferrer" className="hover:underline">
          {text}
        </a>
      ))}
    </p>
  );
}

/** The same, along the bottom of the screen. */
export function Credits(): JSX.Element {
  return (
    <CreditLinks className="absolute bottom-[env(safe-area-inset-bottom)] left-1/2 z-20 -translate-x-1/2 rounded-t bg-ink/70 px-2 py-0.5 whitespace-nowrap text-white/90 max-sm:w-full max-sm:flex-wrap max-sm:justify-center" />
  );
}
