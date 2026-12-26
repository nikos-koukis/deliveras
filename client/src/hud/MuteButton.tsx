import type { JSX } from 'react';
import { el } from '../i18n/el.ts';
import { onTap } from '../input/touch.ts';
import { Sound, toggleSound, useSettings } from '../state/settings.ts';

export function MuteButton(): JSX.Element {
  const isMuted = useSettings((state) => state.sound === Sound.Off);
  return (
    <button
      type="button"
      aria-label={el.mute}
      aria-pressed={isMuted}
      title={el.muteHint}
      {...onTap(toggleSound)}
      className="absolute top-4 left-4 grid size-11 cursor-pointer place-items-center rounded-md bg-paper text-ink shadow-lg transition hover:brightness-95 focus-visible:outline-3 focus-visible:outline-orange max-sm:top-22 pointer-coarse:top-2 pointer-coarse:left-2"
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" strokeLinejoin="round" />
        <path
          d={isMuted ? 'm16 9.5 5 5m0-5-5 5' : 'M15.5 9a4.2 4.2 0 0 1 0 6m2.7-8.7a8 8 0 0 1 0 11.4'}
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}
