import { schema, t, type SchemaType } from '@colyseus/schema';
import { DEFAULT_SCOOTER_COLOR, OrderStatus, type Order, type PlayerState, type ScooterColor } from '@deliveras/shared';

export const OrderSchema = schema(
  {
    status: t.string<OrderStatus>().default(OrderStatus.Idle),
    shopId: t.string().default(''),
    houseId: t.string().default(''),
    heat: t.uint8().default(100),
    integrity: t.uint8().default(100),
    basePayCents: t.uint16().default(0),
    tipCents: t.uint16().default(0),
    offerSecondsLeft: t.uint8().default(0),
  },
  'Order',
);
export type OrderSchema = SchemaType<typeof OrderSchema>;

export const PlayerSchema = schema(
  {
    x: t.float32().default(0),
    z: t.float32().default(0),
    rotY: t.float32().default(0),
    speed: t.float32().default(0),
    nickname: t.string().default(''),
    color: t.string<ScooterColor>().default(DEFAULT_SCOOTER_COLOR),
    isHonking: t.boolean().default(false),
    walletCents: t.uint32().default(0),
    deliveries: t.uint16().default(0),
    order: t.ref(OrderSchema).default(() => new OrderSchema()),
  },
  'Player',
);
export type PlayerSchema = SchemaType<typeof PlayerSchema>;

export const PatrasState = schema({ players: t.map(PlayerSchema) }, 'PatrasState');
export type PatrasState = SchemaType<typeof PatrasState>;

/** Compile-time proof that the synced schemas match the shared types clients rely on. */
type Satisfies<Shape, Actual extends Shape> = Actual;
export type SyncedOrder = Satisfies<Order, OrderSchema>;
export type SyncedPlayer = Satisfies<PlayerState, PlayerSchema>;
