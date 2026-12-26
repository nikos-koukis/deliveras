import {
  DEFAULT_SCOOTER_COLOR,
  NICKNAME_MAX_LENGTH,
  sanitizeNickname,
  SCOOTER_COLORS,
  type ScooterColor,
} from '@deliveras/shared';
import { useEffect, useState, type FormEvent, type JSX } from 'react';
import { unlockAudio } from '../audio/sounds.ts';
import { el } from '../i18n/el.ts';
import { hasTouch } from '../input/touch.ts';
import { askWhoPlays, startShift } from '../net/game-connection.ts';
import { Phase, useGame } from '../state/game-store.ts';
import { DaytimeToggle } from './DaytimeToggle.tsx';
import { GraphicsToggle } from './GraphicsToggle.tsx';
import { StreetSignTitle } from './StreetSignTitle.tsx';

const PLAYERS_REFRESH_MS = 20_000;

/** Whether there is company out there. Says nothing until the server has answered. */
function PlayersNow(): JSX.Element | null {
  const players = useGame((state) => state.playersNow);

  useEffect(() => {
    void askWhoPlays();
    const timer = setInterval(() => {
      // A forgotten tab must not keep the server awake.
      if (!document.hidden) void askWhoPlays();
    }, PLAYERS_REFRESH_MS);
    return () => clearInterval(timer);
  }, []);

  if (players === null) return null;
  return (
    <p className="flex items-center gap-2 text-sm font-semibold">
      <span aria-hidden className={`size-2.5 rounded-full ${players > 0 ? 'bg-good' : 'bg-ink/30'}`} />
      {players > 0 ? el.playing(players) : el.nobodyPlays}
    </p>
  );
}

const COLORS = Object.entries(SCOOTER_COLORS) as Array<[ScooterColor, string]>;

export function Landing(): JSX.Element {
  const [nickname, setNickname] = useState('');
  const [color, setColor] = useState<ScooterColor>(DEFAULT_SCOOTER_COLOR);
  const [hasNameError, setHasNameError] = useState(false);
  const isConnecting = useGame((state) => state.phase === Phase.Connecting);
  const connectionError = useGame((state) => state.error);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const name = sanitizeNickname(nickname);
    setHasNameError(name === null);
    if (name === null) return;
    // Sound needs a user gesture, and this click is the only one we are sure to get.
    unlockAudio();
    void startShift({ nickname: name, color });
  };

  return (
    <div className="absolute inset-0 overflow-y-auto bg-linear-to-r from-enamel-deep/55 via-enamel-deep/15 to-transparent">
      <div className="flex min-h-full max-w-[29rem] flex-col justify-center gap-5 p-5 pb-10 sm:pb-5 sm:pl-14">
        <StreetSignTitle />
        <form noValidate onSubmit={submit} className="flex flex-col gap-5 rounded-md bg-paper p-5 shadow-xl sm:p-6">
          <p className="text-[0.95rem] leading-relaxed text-ink-soft">{el.tagline}</p>
          <PlayersNow />

          <label className="flex flex-col gap-1.5 text-sm font-semibold">
            {el.nickname}
            <input
              type="text"
              value={nickname}
              maxLength={NICKNAME_MAX_LENGTH}
              placeholder={el.nicknamePlaceholder}
              autoComplete="nickname"
              aria-invalid={hasNameError}
              aria-describedby={hasNameError ? 'nickname-error' : undefined}
              onChange={(event) => {
                setNickname(event.target.value);
                setHasNameError(false);
              }}
              className="rounded border-2 border-ink/20 bg-white px-3 py-2.5 text-lg font-medium placeholder:text-ink-soft/70 focus:border-enamel focus:outline-none aria-invalid:border-bad"
            />
            {hasNameError && (
              <span id="nickname-error" role="alert" className="font-medium text-bad">
                {el.nicknameError}
              </span>
            )}
          </label>

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-semibold">{el.scooterColor}</legend>
            <div className="flex flex-wrap gap-2.5">
              {COLORS.map(([id, hex]) => (
                <label key={id} title={el.colors[id]} className="cursor-pointer">
                  <input
                    type="radio"
                    name="color"
                    value={id}
                    checked={color === id}
                    onChange={() => setColor(id)}
                    className="peer sr-only"
                  />
                  <span
                    aria-hidden
                    style={{ backgroundColor: hex }}
                    className="block size-10 rounded-full border-2 border-ink/20 ring-offset-3 ring-offset-paper transition peer-checked:ring-3 peer-checked:ring-enamel peer-focus-visible:ring-3 peer-focus-visible:ring-orange"
                  />
                  <span className="sr-only">{el.colors[id]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <DaytimeToggle />
          <GraphicsToggle />

          <button
            type="submit"
            disabled={isConnecting}
            className="cursor-pointer rounded bg-orange px-6 pt-3 pb-2.5 font-display text-4xl leading-none font-extrabold tracking-wide text-ink transition hover:brightness-110 active:translate-y-px disabled:cursor-wait disabled:opacity-70"
          >
            {isConnecting ? el.connecting : el.startShift}
          </button>
          {connectionError && (
            <p role="alert" className="text-sm font-medium text-bad">
              {connectionError}
            </p>
          )}
          <p className="hidden text-sm font-medium pointer-coarse:portrait:block">{el.turnPhone}</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-dashed border-ink/25 pt-4 text-sm">
            {(hasTouch ? el.touchControls : el.controls).map(({ keys, action }) => (
              <div key={keys} className="contents">
                <dt className="font-semibold">{keys}</dt>
                <dd className="text-ink-soft">{action}</dd>
              </div>
            ))}
          </dl>
        </form>
      </div>
    </div>
  );
}
