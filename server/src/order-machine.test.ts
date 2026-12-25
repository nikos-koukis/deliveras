import { ORDER_TUNING, OrderStatus, type Order, type Point } from '@deliveras/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { OrderMachine } from './order-machine.ts';
import { OrderSchema } from './state.ts';

const SHOP: Point = [0, 0];
const HOUSE: Point = [300, 100];
const RIDE = { shopId: 'shop', houseId: 'house', metres: 400 };

let order: Order;
let machine: OrderMachine;

beforeEach(() => {
  order = new OrderSchema();
  machine = new OrderMachine({
    order,
    dispatch: () => RIDE,
    zones: new Map([
      ['shop', SHOP],
      ['house', HOUSE],
    ]),
    now: 0,
  });
});

/** Rides the machine up to HEADING_TO_HOUSE; returns the moment of pickup. */
function pickUpFood(): number {
  const now = ORDER_TUNING.firstOfferDelayMs;
  machine.tick(now);
  machine.accept(now);
  machine.interact(now, ...SHOP);
  machine.tick(now + ORDER_TUNING.pickedUpMs);
  return now;
}

describe('OrderMachine', () => {
  it('walks the whole lifecycle and pays base + tip', () => {
    expect(order.status).toBe(OrderStatus.Idle);
    machine.tick(ORDER_TUNING.firstOfferDelayMs - 1);
    expect(order.status).toBe(OrderStatus.Idle);

    let now: number = ORDER_TUNING.firstOfferDelayMs;
    machine.tick(now);
    expect(order).toMatchObject({ status: OrderStatus.OfferReceived, shopId: 'shop', houseId: 'house' });

    machine.accept(now);
    expect(order.status).toBe(OrderStatus.HeadingToShop);

    expect(machine.interact(now, ...SHOP)).toBe(0);
    expect(order.status).toBe(OrderStatus.PickedUp);

    now += ORDER_TUNING.pickedUpMs;
    machine.tick(now);
    expect(order.status).toBe(OrderStatus.HeadingToHouse);
    expect(order.heat).toBeLessThan(100);

    const earned = machine.interact(now, ...HOUSE);
    expect(order.status).toBe(OrderStatus.Delivered);
    expect(order.tipCents).toBeGreaterThan(0);
    expect(earned).toBe(order.basePayCents + order.tipCents);

    machine.tick(now + ORDER_TUNING.deliveredMs);
    expect(order).toMatchObject({ status: OrderStatus.Idle, shopId: '', houseId: '', basePayCents: 0 });
  });

  it('counts an ignored offer down, withdraws it and sends another later', () => {
    const offeredAt = ORDER_TUNING.firstOfferDelayMs;
    machine.tick(offeredAt);
    machine.tick(offeredAt + 5_000);
    expect(order.offerSecondsLeft).toBe(ORDER_TUNING.offerLifetimeMs / 1000 - 5);

    const expiredAt = offeredAt + ORDER_TUNING.offerLifetimeMs;
    machine.tick(expiredAt);
    expect(order.status).toBe(OrderStatus.Idle);
    machine.accept(expiredAt);
    expect(order.status).toBe(OrderStatus.Idle);
    machine.tick(expiredAt + ORDER_TUNING.nextOfferDelayMs);
    expect(order.status).toBe(OrderStatus.OfferReceived);
  });

  it('ignores E outside the zone and at the wrong building', () => {
    const now = ORDER_TUNING.firstOfferDelayMs;
    machine.tick(now);
    machine.interact(now, ...SHOP);
    expect(order.status).toBe(OrderStatus.OfferReceived);
    machine.accept(now);
    machine.interact(now, 14, 0);
    machine.interact(now, ...HOUSE);
    expect(order.status).toBe(OrderStatus.HeadingToShop);
  });

  it('pays a delivery once, even when E is pressed twice', () => {
    const now = pickUpFood() + ORDER_TUNING.pickedUpMs;
    expect(machine.interact(now, ...HOUSE)).toBeGreaterThan(0);
    expect(machine.interact(now, ...HOUSE)).toBe(0);
  });

  it('pays only the base for cold food', () => {
    const now = pickUpFood() + 60 * 60 * 1000;
    machine.tick(now);
    expect(order.heat).toBe(0);
    expect(machine.interact(now, ...HOUSE)).toBe(order.basePayCents);
  });

  it('damages food only while it is on the scooter, once per crash', () => {
    machine.crash(0, 15);
    expect(order.integrity).toBe(100);

    const now = pickUpFood() + ORDER_TUNING.pickedUpMs;
    machine.crash(now, 10);
    const afterFirst = order.integrity;
    expect(afterFirst).toBeLessThan(100);
    machine.crash(now + 50, 10);
    expect(order.integrity).toBe(afterFirst);
    machine.crash(now + ORDER_TUNING.crashCooldownMs, 10);
    expect(order.integrity).toBeLessThan(afterFirst);

    for (let hit = 2; hit < 20; hit += 1) machine.crash(now + hit * ORDER_TUNING.crashCooldownMs, 17);
    expect(order.integrity).toBe(0);
  });
});
