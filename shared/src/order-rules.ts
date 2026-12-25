import { clamp } from './geometry.js';

/** Order lifecycle. The room owns every transition; clients only display it. */
export const OrderStatus = {
  Idle: 'IDLE',
  OfferReceived: 'OFFER_RECEIVED',
  HeadingToShop: 'HEADING_TO_SHOP',
  PickedUp: 'PICKED_UP',
  HeadingToHouse: 'HEADING_TO_HOUSE',
  Delivered: 'DELIVERED',
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export interface Order {
  status: OrderStatus;
  /** Empty strings while idle. */
  shopId: string;
  houseId: string;
  /** Food temperature, 100 → 0. */
  heat: number;
  /** Food condition, 100 → 0. */
  integrity: number;
  basePayCents: number;
  /** Filled in on delivery. */
  tipCents: number;
  /** Countdown while an offer is on screen, otherwise 0. */
  offerSecondsLeft: number;
}

/** Timings and money. Kept together so balancing the game is a one-file change. */
export const ORDER_TUNING = {
  firstOfferDelayMs: 4_000,
  nextOfferDelayMs: 6_000,
  offerLifetimeMs: 25_000,
  /** How long the "picked up" and "delivered" confirmations stay before moving on. */
  pickedUpMs: 1_800,
  deliveredMs: 5_000,
  /** Shops and houses closer than this make a pointless ride. */
  minRideMetres: 180,
  basePayCents: 220,
  payPerHundredMetresCents: 45,
  maxTipCents: 350,
  heatBaseMs: 60_000,
  /** Extra heat time per metre: generous, because riders have no GPS. */
  heatPerMetreMs: 260,
  /** Impacts softer than this are scrapes and cost nothing (m/s). */
  minCrashImpact: 3.5,
  integrityLossPerImpact: 2.4,
  maxIntegrityLoss: 45,
  /** One wall hit must not count several times. */
  crashCooldownMs: 700,
} as const;

/** Statuses during which the food is on the scooter. */
export function isCarryingFood(status: OrderStatus): boolean {
  return status === OrderStatus.PickedUp || status === OrderStatus.HeadingToHouse;
}

export function heatDurationMs(rideMetres: number): number {
  return ORDER_TUNING.heatBaseMs + rideMetres * ORDER_TUNING.heatPerMetreMs;
}

/** Remaining heat as a whole percentage, `elapsedMs` after pickup. */
export function heatAfter(elapsedMs: number, durationMs: number): number {
  return Math.ceil(clamp(1 - elapsedMs / durationMs, 0, 1) * 100);
}

/** Integrity percentage points lost in a crash of `impact` m/s. */
export function integrityLoss(impact: number): number {
  if (!(impact >= ORDER_TUNING.minCrashImpact)) return 0;
  return Math.round(Math.min(impact * ORDER_TUNING.integrityLossPerImpact, ORDER_TUNING.maxIntegrityLoss));
}

export function basePayCents(rideMetres: number): number {
  return Math.round(ORDER_TUNING.basePayCents + (rideMetres / 100) * ORDER_TUNING.payPerHundredMetresCents);
}

/** Tip scales with both heat and integrity: cold or crushed food earns none. */
export function tipCents(heat: number, integrity: number): number {
  const quality = (clamp(heat, 0, 100) / 100) * (clamp(integrity, 0, 100) / 100);
  return Math.round(ORDER_TUNING.maxTipCents * quality);
}

export function formatEuros(cents: number): string {
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`;
}
