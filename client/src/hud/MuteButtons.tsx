import type { JSX, ReactNode } from 'react';
import { el } from '../i18n/el.ts';
import { onTap } from '../input/touch.ts';
import { Sound, toggleSound, toggleVoices, useSettings } from '../state/settings.ts';

interface MuteButtonProps {
  label: string;
  hint: string;
  isMuted: boolean;
  onToggle: () => void;
  /** What makes the sound, on the left side of a 24 × 24 picture. */
  children: ReactNode;
}

function MuteButton({ label, hint, isMuted, onToggle, children }: MuteButtonProps): JSX.Element {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={isMuted}
      title={hint}
      {...onTap(onToggle)}
      className="grid size-11 cursor-pointer place-items-center rounded-md bg-paper text-ink shadow-lg transition hover:brightness-95 focus-visible:outline-3 focus-visible:outline-orange"
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="none" stroke="currentColor" strokeWidth="2">
        {children}
        <path
          d={isMuted ? 'm16 9.5 5 5m0-5-5 5' : 'M15.5 9a4.2 4.2 0 0 1 0 6m2.7-8.7a8 8 0 0 1 0 11.4'}
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

/** One for the game and one for the voices, because they get annoying for different reasons. */
export function MuteButtons(): JSX.Element {
  const isGameMuted = useSettings((state) => state.sound === Sound.Off);
  const areVoicesMuted = useSettings((state) => state.voices === Sound.Off);
  return (
    <div className="absolute top-4 left-4 flex gap-2 max-sm:top-22 pointer-coarse:top-2 pointer-coarse:left-2">
      <MuteButton label={el.mute} hint={el.muteHint} isMuted={isGameMuted} onToggle={toggleSound}>
        <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" strokeLinejoin="round" />
      </MuteButton>
      <MuteButton label={el.muteVoices} hint={el.muteVoices} isMuted={areVoicesMuted} onToggle={toggleVoices}>
        <circle cx="7.5" cy="8.5" r="3" fill="currentColor" />
        <path d="M2.5 18.5a5 5 0 0 1 10 0z" fill="currentColor" strokeLinejoin="round" />
      </MuteButton>
    </div>
  );
}
