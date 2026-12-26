import { useEffect, type JSX } from 'react';
import { el } from '../i18n/el.ts';
import { hasTouch, onTap } from '../input/touch.ts';
import { toggleMic } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';
import { Mic, useVoice } from '../state/voice.ts';

const PROBLEM_MS = 7_000;
/** More names than this would climb into the road. */
const MAX_NAMES = hasTouch ? 2 : 3;

/** Opens and closes the microphone. Green for as long as it is open, with a ring while it hears you. */
export function MicButton(): JSX.Element {
  const mic = useVoice((state) => state.mic);
  const isSpeaking = useVoice((state) => state.isSpeaking);
  const isOpen = mic === Mic.Open;
  return (
    <button
      type="button"
      aria-label={`${el.microphone}: ${el.micStates[mic]}`}
      aria-busy={mic === Mic.Opening}
      {...onTap(toggleMic)}
      className={`flex h-12 min-w-12 cursor-pointer items-center justify-center gap-2.5 rounded-full text-sm font-semibold shadow-lg transition aria-busy:opacity-60 ${
        isOpen ? 'bg-good text-white' : 'bg-paper text-ink pointer-coarse:opacity-85'
      } ${isSpeaking ? 'ring-4 ring-white' : ''} ${hasTouch ? '' : 'pr-2.5 pl-3 hover:brightness-95'}`}
    >
      <svg viewBox="0 0 24 24" aria-hidden className="size-7" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
        <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21m-3.5 0h7" strokeLinecap="round" />
        {!isOpen && (
          <>
            <path d="m5.5 2.5 16 19" className="stroke-paper" />
            <path d="m3.5 3 16 19" strokeLinecap="round" />
          </>
        )}
      </svg>
      {!hasTouch && (
        <>
          {el.micStates[mic]}
          <kbd className="rounded-full bg-ink/85 px-2.5 py-1 font-display text-lg leading-none font-extrabold text-white">
            V
          </kbd>
        </>
      )}
    </button>
  );
}

/** Who is speaking, even when they are streets away, and why our own microphone does not open. */
export function Speakers(): JSX.Element {
  const problem = useVoice((state) => state.problem);
  const speaking = useVoice((state) => state.speaking);
  const others = useGame((state) => state.others);

  useEffect(() => {
    if (!problem) return undefined;
    const timer = setTimeout(() => useVoice.setState({ problem: null }), PROBLEM_MS);
    return () => clearTimeout(timer);
  }, [problem]);

  // Both at once would not fit above the buttons of a phone.
  if (problem) {
    return (
      <p role="alert" className="max-w-56 rounded bg-bad low:max-w-68 px-2.5 py-1.5 text-xs font-semibold text-white">
        {el.micProblems[problem]}
      </p>
    );
  }
  return (
    <>
      {speaking.slice(0, MAX_NAMES).map((id) => (
        <p
          key={id}
          className="flex items-center gap-1.5 rounded bg-good px-2 py-1 text-xs font-semibold whitespace-nowrap text-white"
        >
          <SpeakingIcon />
          {others[id]?.nickname}
        </p>
      ))}
    </>
  );
}

/** Three bars of a voice. */
export function SpeakingIcon(): JSX.Element {
  return (
    <svg viewBox="0 0 12 12" role="img" aria-label={el.speaking} className="size-3" stroke="currentColor">
      <path d="M2 4.5v3M6 1.5v9m4-7v5" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}
