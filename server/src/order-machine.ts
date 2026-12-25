import {
  basePayCents,
  distance,
  heatAfter,
  heatDurationMs,
  integrityLoss,
  isCarryingFood,
  ORDER_TUNING,
  OrderStatus,
  tipCents,
  ZONE_INTERACT_RADIUS,
  type Order,
  type Point,
} from '@deliveras/shared';
import type { Dispatcher, Ride } from './dispatcher.ts';

/** Extra reach on the server: its copy of the rider lags behind by a few network ticks. */
const LATENCY_SLACK_METRES = 3;

export type OrderTuning = { readonly [Key in keyof typeof ORDER_TUNING]: number };

/**
 * One rider's order lifecycle:
 * IDLE → OFFER_RECEIVED → HEADING_TO_SHOP → PICKED_UP → HEADING_TO_HOUSE → DELIVERED → IDLE.
 *
 * It writes straight into `order`, which in the room is the synced schema. Time always
 * comes in as an argument, so the whole lifecycle can be tested without waiting.
 */
export class OrderMachine {
  private readonly order: Order;
  private readonly dispatch: Dispatcher;
  private readonly zones: ReadonlyMap<string, Point>;
  private readonly tuning: OrderTuning;

  private ride: Ride | undefined;
  private nextOfferAt: number;
  private statusSince: number;
  private pickedUpAt = 0;
  private lastCrashAt = -Infinity;

  constructor(options: {
    order: Order;
    dispatch: Dispatcher;
    zones: ReadonlyMap<string, Point>;
    now: number;
    tuning?: OrderTuning;
  }) {
    this.order = options.order;
    this.dispatch = options.dispatch;
    this.zones = options.zones;
    this.tuning = options.tuning ?? ORDER_TUNING;
    this.statusSince = options.now;
    this.nextOfferAt = options.now + this.tuning.firstOfferDelayMs;
  }

  /** Advances everything that depends on time: offers, heat and the short confirmations. */
  tick(now: number): void {
    const { order, tuning } = this;
    const inStatus = now - this.statusSince;
    if (isCarryingFood(order.status) && this.ride) {
      order.heat = heatAfter(now - this.pickedUpAt, heatDurationMs(this.ride.metres));
    }
    switch (order.status) {
      case OrderStatus.Idle:
        if (now >= this.nextOfferAt) this.offer(now);
        break;
      case OrderStatus.OfferReceived:
        order.offerSecondsLeft = Math.ceil(Math.max(0, tuning.offerLifetimeMs - inStatus) / 1000);
        if (inStatus >= tuning.offerLifetimeMs) this.reset(now);
        break;
      case OrderStatus.PickedUp:
        if (inStatus >= tuning.pickedUpMs) this.enter(OrderStatus.HeadingToHouse, now);
        break;
      case OrderStatus.Delivered:
        if (inStatus >= tuning.deliveredMs) this.reset(now);
        break;
      case OrderStatus.HeadingToShop:
      case OrderStatus.HeadingToHouse:
        break;
    }
  }

  accept(now: number): void {
    if (this.order.status !== OrderStatus.OfferReceived) return;
    this.order.offerSecondsLeft = 0;
    this.enter(OrderStatus.HeadingToShop, now);
  }

  /**
   * The rider pressed E at (x, z). Picks up or drops off when they are in the right zone.
   * Returns the cents earned: 0 unless this completed a delivery.
   */
  interact(now: number, x: number, z: number): number {
    const { order } = this;
    if (order.status === OrderStatus.HeadingToShop && this.isAt(order.shopId, x, z)) {
      this.pickedUpAt = now;
      order.heat = 100;
      order.integrity = 100;
      this.enter(OrderStatus.PickedUp, now);
      return 0;
    }
    if (order.status === OrderStatus.HeadingToHouse && this.isAt(order.houseId, x, z)) {
      order.tipCents = tipCents(order.heat, order.integrity);
      this.enter(OrderStatus.Delivered, now);
      return order.basePayCents + order.tipCents;
    }
    return 0;
  }

  crash(now: number, impact: number): void {
    if (!isCarryingFood(this.order.status)) return;
    if (now - this.lastCrashAt < this.tuning.crashCooldownMs) return;
    const loss = integrityLoss(impact);
    if (loss === 0) return;
    this.lastCrashAt = now;
    this.order.integrity = Math.max(0, this.order.integrity - loss);
  }

  private offer(now: number): void {
    const { order } = this;
    this.ride = this.dispatch();
    order.shopId = this.ride.shopId;
    order.houseId = this.ride.houseId;
    order.basePayCents = basePayCents(this.ride.metres);
    order.offerSecondsLeft = Math.ceil(this.tuning.offerLifetimeMs / 1000);
    this.enter(OrderStatus.OfferReceived, now);
  }

  private reset(now: number): void {
    const { order } = this;
    this.ride = undefined;
    order.shopId = '';
    order.houseId = '';
    order.heat = 100;
    order.integrity = 100;
    order.basePayCents = 0;
    order.tipCents = 0;
    order.offerSecondsLeft = 0;
    this.nextOfferAt = now + this.tuning.nextOfferDelayMs;
    this.enter(OrderStatus.Idle, now);
  }

  private enter(status: OrderStatus, now: number): void {
    this.order.status = status;
    this.statusSince = now;
  }

  private isAt(poiId: string, x: number, z: number): boolean {
    const zone = this.zones.get(poiId);
    return zone !== undefined && distance(x, z, zone[0], zone[1]) <= ZONE_INTERACT_RADIUS + LATENCY_SLACK_METRES;
  }
}
