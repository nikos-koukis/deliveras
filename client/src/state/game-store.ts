import { OrderStatus, type Order, type Pose, type ScooterColor } from '@deliveras/shared';
import { create } from 'zustand';

export const Phase = { Landing: 'landing', Connecting: 'connecting', Riding: 'riding' } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

/** The rarely changing part of a rider; positions are in `live`. */
export interface RiderInfo {
  id: string;
  nickname: string;
  color: ScooterColor;
}

export const IDLE_ORDER: Order = {
  status: OrderStatus.Idle,
  shopId: '',
  houseId: '',
  heat: 100,
  integrity: 100,
  basePayCents: 0,
  tipCents: 0,
  offerSecondsLeft: 0,
};

export interface GameState {
  phase: Phase;
  error: string | null;
  isReconnecting: boolean;
  me: RiderInfo | null;
  spawn: Pose | null;
  /** Other riders, keyed by session id. */
  others: Readonly<Record<string, RiderInfo>>;
  order: Order;
  walletCents: number;
  deliveries: number;
  /** How many people play, as the server told the start form. Null until it answers. */
  playersNow: number | null;
  /** True while the rider is close enough to the target to press E. */
  isInZone: boolean;
}

const initialState: GameState = {
  phase: Phase.Landing,
  error: null,
  isReconnecting: false,
  me: null,
  spawn: null,
  others: {},
  order: IDLE_ORDER,
  walletCents: 0,
  deliveries: 0,
  playersNow: null,
  isInZone: false,
};

export const useGame = create<GameState>()(() => initialState);

export function resetGame(error: string | null = null): void {
  useGame.setState({ ...initialState, error });
}
