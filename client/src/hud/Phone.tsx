import {
  formatClue,
  formatEuros,
  isCarryingFood,
  OrderStatus,
  type Order,
  type POI,
  type PoiAnchor,
} from '@deliveras/shared';
import { use, useEffect, type JSX, type ReactNode } from 'react';
import { playSuccess } from '../audio/sounds.ts';
import { loadCity, type City } from '../game/world/world-data.ts';
import { el } from '../i18n/el.ts';
import { interact } from '../net/game-connection.ts';
import { useGame } from '../state/game-store.ts';

function Title({ children }: { children: ReactNode }): JSX.Element {
  return (
    <h2 className="font-display text-3xl leading-none font-extrabold pointer-coarse:text-xl pointer-coarse:leading-none low:text-base low:leading-none">
      {children}
    </h2>
  );
}

function Meter({ label, value, color }: { label: string; value: number; color: string }): JSX.Element {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex justify-between text-sm font-semibold pointer-coarse:text-xs">
        <span>{label}</span>
        <span className="tabular-nums">{value}%</span>
      </div>
      <div
        role="meter"
        aria-label={label}
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 overflow-hidden rounded-full bg-ink/12"
      >
        <div
          className="h-full origin-left rounded-full transition-transform duration-300"
          style={{ transform: `scaleX(${value / 100})`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

/** The address in words, plus the nearest corner: everything a rider gets instead of GPS. */
function Clue({ poi, anchor }: { poi: POI; anchor: PoiAnchor }): JSX.Element {
  return (
    <div className="flex flex-col gap-1.5 pointer-coarse:gap-0.5">
      <p className="text-[1.05rem] leading-snug font-medium pointer-coarse:text-sm pointer-coarse:leading-tight low:text-xs low:leading-tight">
        {formatClue(poi, anchor)}
      </p>
      <p className="text-sm text-ink-soft low:text-xs">
        {el.crossStreet} <strong className="font-semibold text-ink">{anchor.crossStreetLabel}</strong>
      </p>
    </div>
  );
}

function Amount({ label, cents, isTotal = false }: { label: string; cents: number; isTotal?: boolean }): JSX.Element {
  return (
    <div
      className={
        isTotal
          ? 'flex items-baseline justify-between border-t border-dashed border-ink/30 pt-2 font-semibold'
          : 'flex justify-between text-sm low:text-xs'
      }
    >
      <dt>{label}</dt>
      <dd
        className={
          isTotal
            ? 'font-display text-4xl leading-none font-extrabold tabular-nums pointer-coarse:text-2xl pointer-coarse:leading-none'
            : 'tabular-nums'
        }
      >
        {formatEuros(cents)}
      </dd>
    </div>
  );
}

function OrderScreen({ order, city }: { order: Order; city: City }): JSX.Element {
  const shop = city.shops.find(({ id }) => id === order.shopId);
  const house = city.houses.find(({ id }) => id === order.houseId);
  const anchors = city.world.anchors;

  if (order.status === OrderStatus.Idle || !shop || !house) {
    return (
      <>
        <Title>{el.idleTitle}</Title>
        <p className="text-sm text-ink-soft">{el.idleBody}</p>
      </>
    );
  }
  if (order.status === OrderStatus.OfferReceived) {
    return (
      <>
        <div className="flex items-baseline justify-between gap-2">
          <Title>{el.offerTitle}</Title>
          <span className="text-sm whitespace-nowrap text-ink-soft tabular-nums">
            {order.offerSecondsLeft} {el.seconds}
          </span>
        </div>
        <p className="text-lg leading-tight font-semibold pointer-coarse:text-base pointer-coarse:leading-tight low:text-sm low:leading-tight">
          {shop.name}{' '}
          <span className="block text-sm font-medium text-ink-soft pointer-coarse:hidden">
            {el.shopTypes[shop.type]}
          </span>
        </p>
        <Clue poi={shop} anchor={anchors[shop.id]!} />
        <dl>
          <Amount label={el.basePay} cents={order.basePayCents} />
        </dl>
        <button
          type="button"
          onClick={interact}
          className="flex cursor-pointer items-center justify-center gap-2 rounded bg-orange px-4 pt-2.5 pb-2 font-display text-2xl leading-none font-extrabold text-ink transition hover:brightness-110 active:translate-y-px pointer-coarse:hidden"
        >
          {el.accept} <kbd className="rounded bg-ink px-2 pt-1 pb-0.5 text-lg leading-none text-white">E</kbd>
        </button>
      </>
    );
  }
  if (order.status === OrderStatus.HeadingToShop) {
    return (
      <>
        <Title>{el.toShop}</Title>
        <p className="text-lg leading-tight font-semibold pointer-coarse:text-base pointer-coarse:leading-tight low:text-sm low:leading-tight">
          {shop.name}
        </p>
        <Clue poi={shop} anchor={anchors[shop.id]!} />
      </>
    );
  }
  if (order.status === OrderStatus.Delivered) {
    return (
      <>
        <Title>{el.delivered}</Title>
        <dl className="flex flex-col gap-1.5">
          <Amount label={el.basePay} cents={order.basePayCents} />
          <Amount label={el.tip} cents={order.tipCents} />
          <Amount label={el.total} cents={order.basePayCents + order.tipCents} isTotal />
        </dl>
      </>
    );
  }
  return (
    <>
      <Title>{order.status === OrderStatus.PickedUp ? el.pickedUp : el.toHouse}</Title>
      <Clue poi={house} anchor={anchors[house.id]!} />
      <div className="flex flex-col gap-3 *:flex-1 pointer-coarse:flex-row">
        <Meter label={el.heat} value={order.heat} color={order.heat > 35 ? 'var(--color-orange)' : '#4a86b8'} />
        <Meter
          label={el.integrity}
          value={order.integrity}
          color={order.integrity > 45 ? 'var(--color-good)' : 'var(--color-bad)'}
        />
      </div>
    </>
  );
}

/** Smartphone on a handlebar mount: the only place order information appears. */
export function Phone(): JSX.Element {
  const city = use(loadCity());
  const order = useGame((state) => state.order);
  const isOffer = order.status === OrderStatus.OfferReceived;
  const isDelivered = order.status === OrderStatus.Delivered;
  const hasFood = isCarryingFood(order.status);

  useEffect(() => {
    if (isDelivered || hasFood) playSuccess();
  }, [isDelivered, hasFood]);

  return (
    <aside
      aria-label={el.phone}
      className="absolute right-4 bottom-0 w-[min(18.5rem,calc(100vw-2rem))] select-none max-md:bottom-38 pointer-coarse:top-15 pointer-coarse:right-2 pointer-coarse:bottom-auto pointer-coarse:w-64 pointer-coarse:landscape:top-2 pointer-coarse:portrait:w-[calc(100cqw-1rem)]"
    >
      <div
        className={`rounded-t-[1.9rem] rounded-b-[1.4rem] bg-[#14161b] p-2.5 shadow-2xl pointer-coarse:rounded-xl pointer-coarse:p-1 ${isOffer ? 'animate-ring' : ''}`}
      >
        <div
          aria-live="polite"
          className="flex min-h-52 flex-col gap-3 rounded-[1.35rem] bg-paper px-4 pt-3 pb-4 max-md:min-h-0 pointer-coarse:min-h-0 pointer-coarse:gap-1.5 pointer-coarse:rounded-lg pointer-coarse:px-3 pointer-coarse:py-2 low:gap-1 low:py-1.5"
        >
          <span aria-hidden className="mx-auto h-1.5 w-14 rounded-full bg-ink/20 pointer-coarse:hidden" />
          <OrderScreen order={order} city={city} />
        </div>
      </div>
      {/* Clamp and stem of the handlebar mount */}
      <div aria-hidden className="mx-auto flex w-fit flex-col items-center max-md:hidden pointer-coarse:hidden">
        <span className="h-3 w-28 rounded-b-md bg-[#2c2e34]" />
        <span className="h-6 w-8 bg-[#3a3d44]" />
      </div>
    </aside>
  );
}
