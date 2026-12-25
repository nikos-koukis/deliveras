import { CHAT_MAX_LENGTH, ChatKind, ClientMessage, sanitizeChatText } from '@deliveras/shared';
import { useEffect, useRef, useState, type FormEvent, type JSX } from 'react';
import { el } from '../i18n/el.ts';
import { releaseAll } from '../input/controls.ts';
import { send } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';
import { CHAT_INPUT_ID } from './chat-focus.ts';

export function Chat(): JSX.Element {
  const lines = useGame((state) => state.chat);
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [lines]);

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const text = sanitizeChatText(draft);
    if (text) send(ClientMessage.Chat, { text });
    setDraft('');
    // Back to the handlebar.
    event.currentTarget.querySelector('input')?.blur();
  };

  return (
    <section
      aria-label={el.chatTitle}
      className="absolute bottom-4 left-4 flex w-[min(21rem,calc(100vw-2rem))] flex-col gap-2 max-md:bottom-7 max-sm:bottom-12"
    >
      <ul ref={list} aria-live="polite" className="flex max-h-40 flex-col gap-1 overflow-y-auto max-md:max-h-20">
        {lines.length === 0 && (
          <li className="w-fit rounded bg-ink/60 px-2.5 py-1 text-sm text-white/90">{el.chatEmpty}</li>
        )}
        {lines.map(({ id, nickname, text, kind }) => (
          <li key={id} className="w-fit max-w-full rounded bg-ink/70 px-2.5 py-1 text-sm break-words text-white">
            <span className="font-semibold text-[#ffc48a]">{nickname}</span>{' '}
            <span className={kind === ChatKind.Shoutout ? 'font-semibold italic' : undefined}>{text}</span>
          </li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <label htmlFor={CHAT_INPUT_ID} className="sr-only">
          {el.chatInput}
        </label>
        <input
          id={CHAT_INPUT_ID}
          type="text"
          value={draft}
          maxLength={CHAT_MAX_LENGTH}
          placeholder={el.chatPlaceholder}
          autoComplete="off"
          onFocus={releaseAll}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') event.currentTarget.blur();
          }}
          className="w-full rounded bg-paper/90 px-3 py-2 text-sm placeholder:text-ink-soft focus:bg-white focus:outline-3 focus:outline-orange"
        />
      </form>
    </section>
  );
}
