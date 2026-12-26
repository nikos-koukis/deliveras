import { ClientMessage, SHOUTOUTS } from '@deliveras/shared';
import { useState, type JSX } from 'react';
import { el } from '../i18n/el.ts';
import { onTap } from '../input/touch.ts';
import { send } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';
import { ChatForm, ChatLines } from './Chat.tsx';

const PANEL_ID = 'touch-chat';

/** On a phone the chat stays folded away: the thumbs need the room, and bubbles show what is being said. */
export function TouchChat(): JSX.Element {
  const latest = useGame((state) => state.chat.at(-1)?.id ?? 0);
  const [isOpen, setIsOpen] = useState(false);
  const [seen, setSeen] = useState(0);
  const hasNews = !isOpen && latest > seen;

  const setOpen = (next: boolean): void => {
    setIsOpen(next);
    setSeen(latest);
  };

  return (
    <section aria-label={el.chatTitle}>
      <button
        type="button"
        aria-label={hasNews ? el.chatNews : el.chatTitle}
        aria-expanded={isOpen}
        aria-controls={PANEL_ID}
        {...onTap(() => setOpen(!isOpen))}
        className="absolute top-2 left-15 grid size-11 place-items-center rounded-md bg-paper text-ink shadow-lg"
      >
        <svg viewBox="0 0 24 24" aria-hidden className="size-6" fill="currentColor">
          <path d="M4 4h16a1.5 1.5 0 0 1 1.5 1.5v10A1.5 1.5 0 0 1 20 17h-9l-5 4v-4H4a1.5 1.5 0 0 1-1.5-1.5v-10A1.5 1.5 0 0 1 4 4z" />
        </svg>
        {hasNews && <span className="absolute -top-1 -right-1 size-3.5 rounded-full border-2 border-paper bg-orange" />}
      </button>
      {isOpen && (
        // At the top, because the keyboard of the phone covers the lower half. Over the order for as long as it is open.
        <div
          id={PANEL_ID}
          className="absolute top-15 left-2 z-10 flex w-[min(27rem,calc(100vw-1rem))] flex-col gap-2 rounded-md bg-ink/85 p-2 shadow-xl"
        >
          <ChatForm onSent={() => setOpen(false)} />
          <div className="flex flex-wrap gap-1.5">
            {SHOUTOUTS.map((text, index) => (
              <button
                key={text}
                type="button"
                {...onTap(() => {
                  send(ClientMessage.Shoutout, { index });
                  setOpen(false);
                })}
                className="min-h-11 rounded bg-paper px-2 text-xs font-semibold text-ink"
              >
                {text}
              </button>
            ))}
          </div>
          <ChatLines />
        </div>
      )}
    </section>
  );
}
