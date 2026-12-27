import { OrderStatus } from '@deliveras/shared';
import { useState, type JSX, type PointerEvent, type ReactNode } from 'react';
import { el } from '../i18n/el.ts';
import { holdWith, type DriveInput } from '../input/controls.ts';
import { onTap } from '../input/touch.ts';
import { honk, interact } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';
import { MicButton, Speakers } from './Microphone.tsx';
import { SmoothnessPill } from './Smoothness.tsx';

interface HoldButton {
  control: keyof DriveInput;
  label: string;
  className: string;
  face: ReactNode;
}

const Arrow = ({ d }: { d: string }): JSX.Element => (
  <svg viewBox="0 0 24 24" aria-hidden className="size-3/5" fill="currentColor">
    <path d={d} />
  </svg>
);

/** Sizes shrink with the screen, so that both thumbs still fit next to each other on the narrowest phones. */
const STEERING: readonly HoldButton[] = [
  {
    control: 'left',
    label: el.steerLeft,
    className: 'enamel-plate size-[min(4.75rem,20cqw,30cqh)]',
    face: <Arrow d="M2 12 12 3v6h10v6H12v6z" />,
  },
  {
    control: 'right',
    label: el.steerRight,
    className: 'enamel-plate size-[min(4.75rem,20cqw,30cqh)]',
    face: <Arrow d="M22 12 12 3v6H2v6h10v6z" />,
  },
];

const PEDALS: readonly HoldButton[] = [
  {
    control: 'back',
    label: el.brake,
    className: 'size-[min(4.25rem,18cqw,20cqh)] rounded-full bg-paper text-xl text-ink shadow-lg',
    face: el.brake,
  },
  {
    control: 'forward',
    label: el.gas,
    className: 'size-[min(5.75rem,24cqw,24cqh)] rounded-full bg-orange text-3xl text-ink shadow-lg',
    face: el.gas,
  },
];

/** Buttons that work for as long as they are held. A thumb can slide from one to the other without letting go. */
function HoldPad({ label, buttons }: { label: string; buttons: readonly HoldButton[] }): JSX.Element {
  const [held, setHeld] = useState<Readonly<Record<number, keyof DriveInput>>>({});

  const press = ({ currentTarget, clientX, pointerId }: PointerEvent<HTMLDivElement>): void => {
    // The nearest one, not the one underneath: thumbs drift while the eyes are on the road.
    const distances = Array.from(currentTarget.children, (button) => {
      const { left, width } = button.getBoundingClientRect();
      return Math.abs(left + width / 2 - clientX);
    });
    const { control } = buttons[distances.indexOf(Math.min(...distances))]!;
    holdWith(pointerId, control);
    setHeld((now) => (now[pointerId] === control ? now : { ...now, [pointerId]: control }));
  };
  const release = ({ pointerId }: PointerEvent): void => {
    holdWith(pointerId, null);
    setHeld(({ [pointerId]: _released, ...rest }) => rest);
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="flex items-end gap-2"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        press(event);
      }}
      onPointerMove={(event) => {
        if (event.pointerId in held) press(event);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      {buttons.map(({ control, label: name, className, face }) => (
        <button
          key={control}
          type="button"
          tabIndex={-1}
          aria-label={name}
          data-held={Object.values(held).includes(control) || undefined}
          className={`grid place-items-center font-display leading-none font-extrabold opacity-85 transition-transform duration-75 data-held:scale-93 data-held:opacity-100 data-held:brightness-110 ${className}`}
        >
          {face}
        </button>
      ))}
    </div>
  );
}

/** One button for the next step of the order, always in the same place: the E key of a phone. */
function NextStep(): JSX.Element | null {
  const label = useGame(({ order, isInZone }) => {
    if (order.status === OrderStatus.OfferReceived) return el.touchAccept;
    if (!isInZone) return null;
    if (order.status === OrderStatus.HeadingToShop) return el.touchPickup;
    return order.status === OrderStatus.HeadingToHouse ? el.touchDropoff : null;
  });
  if (!label) return null;
  return (
    <div role="status" className="animate-rise">
      <button
        type="button"
        {...onTap(interact)}
        className="h-13 rounded-full border-3 border-white bg-good px-5 pt-0.5 font-display text-2xl leading-none font-extrabold text-white shadow-xl active:brightness-110"
      >
        {label}
      </button>
    </div>
  );
}

/** What the keyboard does on a computer: the left thumb steers, honks and opens the microphone, the right one rides and brakes. */
export function TouchControls(): JSX.Element {
  const online = useGame((state) => Object.keys(state.others).length + 1);
  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-[max(1rem,env(safe-area-inset-bottom))] flex items-end justify-between pr-4 pl-5 select-none *:pointer-events-auto"
      // Holding a button long enough would open the browser's menu.
      onContextMenu={(event) => event.preventDefault()}
    >
      <div className="flex flex-col items-start gap-3 low:gap-2">
        <div className="flex flex-col items-start gap-1">
          <Speakers />
          {/* In one line where there is room for it, which is always when the phone lies on its side. */}
          <div className="flex flex-wrap gap-1 text-xs font-semibold whitespace-nowrap text-white">
            <p className="rounded bg-ink/70 px-2 py-1">{el.playing(online)}</p>
            <SmoothnessPill />
          </div>
        </div>
        {/* Above the arrows, or next to them where the screen is too low for that. */}
        <div className="flex flex-col items-start gap-3 low:flex-row-reverse low:items-center low:gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label={el.horn}
              onPointerDown={honk}
              className="grid size-12 place-items-center rounded-full bg-paper text-ink opacity-85 shadow-lg active:scale-93 active:opacity-100"
            >
              <svg viewBox="0 0 24 24" aria-hidden className="size-7" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M3 10v4h3l9 5V5L6 10z" fill="currentColor" strokeLinejoin="round" />
                <path d="m18.5 8 2.5-1.5M19 12h3m-3.5 4 2.5 1.5" strokeLinecap="round" />
              </svg>
            </button>
            <MicButton />
          </div>
          <HoldPad label={el.steering} buttons={STEERING} />
        </div>
      </div>
      {/* Next to the pedals when the phone lies on its side, above them when it stands. */}
      <div className="flex items-end gap-3 portrait:flex-col">
        <NextStep />
        <HoldPad label={el.pedals} buttons={PEDALS} />
      </div>
    </div>
  );
}
