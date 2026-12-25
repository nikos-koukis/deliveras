import type { JSX } from 'react';
import { el } from '../i18n/el.ts';

const CREDITS = [
  { href: 'https://www.openstreetmap.org/copyright', text: el.mapCredit },
  { href: 'https://freesound.org/people/Silbad/sounds/414264/', text: el.hornCredit },
  { href: 'https://creativecommons.org/licenses/by/4.0/', text: el.hornLicence },
];

/** The licences of the map and of the horn ask for this line wherever they are used. */
export function Credits(): JSX.Element {
  return (
    <p className="absolute bottom-0 left-1/2 z-20 flex -translate-x-1/2 gap-2 rounded-t bg-ink/70 px-2 py-0.5 text-[0.6875rem] whitespace-nowrap text-white/90">
      {CREDITS.map(({ href, text }) => (
        <a key={href} href={href} target="_blank" rel="noreferrer" className="hover:underline">
          {text}
        </a>
      ))}
    </p>
  );
}
