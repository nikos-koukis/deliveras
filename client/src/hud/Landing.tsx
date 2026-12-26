import { sanitizeNickname } from '@deliveras/shared';
import { useEffect, useRef, useState, type FormEvent, type JSX, type ReactNode } from 'react';
import { unlockAudio } from '../audio/sounds.ts';
import { el } from '../i18n/el.ts';
import { hasTouch } from '../input/touch.ts';
import { askWhoPlays, startShift } from '../net/game-connection.ts';
import { Phase, useGame } from '../state/game-store.ts';
import { needsHomeScreen } from '../state/home-screen.ts';
import { rememberRider, useSettings } from '../state/settings.ts';
import { CreditLinks } from './Credits.tsx';
import { DaytimeToggle } from './DaytimeToggle.tsx';
import { GraphicsToggle } from './GraphicsToggle.tsx';
import { ColorField, NameField } from './RiderFields.tsx';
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

function StartButton(): JSX.Element {
  const isConnecting = useGame((state) => state.phase === Phase.Connecting);
  const connectionError = useGame((state) => state.error);
  return (
    <>
      <button
        type="submit"
        disabled={isConnecting}
        className="cursor-pointer rounded bg-orange px-6 pt-3 pb-2.5 font-display text-4xl leading-none font-extrabold tracking-wide text-ink transition hover:brightness-110 active:translate-y-px disabled:cursor-wait disabled:opacity-70 pointer-coarse:pt-2 pointer-coarse:pb-1.5"
      >
        {isConnecting ? el.connecting : el.startShift}
      </button>
      {connectionError && (
        <p role="alert" className="text-sm font-medium text-bad">
          {connectionError}
        </p>
      )}
    </>
  );
}

function ControlsList({ controls }: { controls: ReadonlyArray<{ keys: string; action: string }> }): JSX.Element {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-dashed border-ink/25 pt-4 text-sm first:border-0 first:pt-0">
      {controls.map(({ keys, action }) => (
        <div key={keys} className="contents">
          <dt className="font-semibold">{keys}</dt>
          <dd className="text-ink-soft">{action}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The parts of the form that are the same on every device. */
interface Parts {
  name: ReactNode;
  color: ReactNode;
}

function DesktopForm({ name, color }: Parts): JSX.Element {
  return (
    <div className="flex min-h-full max-w-[29rem] flex-col justify-center gap-5 p-5 pb-10 sm:pb-5 sm:pl-14">
      <StreetSignTitle />
      <div className="flex flex-col gap-5 rounded-md bg-paper p-5 shadow-xl sm:p-6">
        <p className="text-[0.95rem] leading-relaxed text-ink-soft">{el.tagline}</p>
        <PlayersNow />
        {name}
        {color}
        <DaytimeToggle />
        <GraphicsToggle />
        <StartButton />
        <ControlsList controls={el.controls} />
      </div>
    </div>
  );
}

const CARD = 'flex flex-col gap-3 rounded-md bg-paper p-3 shadow-xl';

/**
 * Name, colour and start fit on the first screen, whichever way the phone is held. The rest comes after them:
 * underneath when it stands, next to them when it lies on its side.
 */
function PhoneForm({ name, color }: Parts): JSX.Element {
  return (
    <div className="p-safe-3 mx-auto grid min-h-full max-w-md content-center gap-3 landscape:max-w-5xl landscape:grid-cols-2 landscape:grid-rows-[auto_1fr] landscape:content-normal landscape:items-start">
      <StreetSignTitle />
      <div className={`${CARD} landscape:row-span-2`}>
        {name}
        {color}
        <StartButton />
        <details
          className="group border-t border-dashed border-ink/25"
          onToggle={({ currentTarget }) => {
            if (currentTarget.open) currentTarget.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
          }}
        >
          <summary className="-mb-3 flex h-12 cursor-pointer list-none items-center gap-2 text-sm font-semibold group-open:mb-0 [&::-webkit-details-marker]:hidden">
            <svg viewBox="0 0 12 12" aria-hidden className="size-3 transition-transform group-open:rotate-90">
              <path d="m4 1.5 5 4.5-5 4.5z" fill="currentColor" />
            </svg>
            {el.settings}
            <span className="font-normal text-ink-soft">{el.settingsHint}</span>
          </summary>
          <div className="flex flex-col gap-4 pb-1">
            <GraphicsToggle />
            <DaytimeToggle />
          </div>
        </details>
      </div>
      <div className={CARD}>
        <PlayersNow />
        {needsHomeScreen() && <p className="text-sm font-medium">{el.homeScreen}</p>}
        <p className="text-sm font-medium landscape:hidden">{el.turnPhone}</p>
        <p className="text-sm text-ink-soft">{el.tagline}</p>
        <ControlsList controls={el.touchControls} />
        <CreditLinks className="flex-wrap text-ink-soft" />
      </div>
    </div>
  );
}

export function Landing(): JSX.Element {
  const [nickname, setNickname] = useState(() => useSettings.getState().nickname);
  const [color, setColor] = useState(() => useSettings.getState().color);
  const [hasNameError, setHasNameError] = useState(false);
  const nameInput = useRef<HTMLInputElement>(null);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    const name = sanitizeNickname(nickname);
    setHasNameError(name === null);
    if (name === null) {
      nameInput.current?.focus();
      return;
    }
    // Puts the keyboard of a phone away, which would otherwise still cover the road.
    nameInput.current?.blur();
    // Sound needs a user gesture, and this click is the only one we are sure to get.
    unlockAudio();
    rememberRider({ nickname: name, color });
    void startShift({ nickname: name, color });
  };

  const Layout = hasTouch ? PhoneForm : DesktopForm;
  return (
    <form
      noValidate
      onSubmit={submit}
      className="absolute inset-0 overflow-y-auto bg-linear-to-r from-enamel-deep/55 via-enamel-deep/15 to-transparent"
    >
      <Layout
        name={
          <NameField
            ref={nameInput}
            value={nickname}
            hasError={hasNameError}
            onChange={(value) => {
              setNickname(value);
              setHasNameError(false);
            }}
          />
        }
        color={<ColorField value={color} onChange={setColor} />}
      />
    </form>
  );
}
