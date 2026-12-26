import { OrderStatus, type ChatEntry, type Order, type Pose, type ScooterColor } from '@deliveras/shared';
import { create } from 'zustand';

export const Phase = { Landing: 'landing', Connecting: 'connecting', Riding: 'riding' } as const;
export type Phase = (typeof Phase)[keyof typeof Phase];

/** The rarely changing part of a rider; positions are in `live`. */
export interface RiderInfo {
  id: string;
  nickname: string;
  color: ScooterColor;
}

export interface ChatLine extends ChatEntry {
  id: number;
}

const MAX_CHAT_LINES = 30;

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
  chat: readonly ChatLine[];
  /** Latest line per rider, shown as a speech bubble until it expires. */
  bubbles: Readonly<Record<string, ChatLine>>;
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
  chat: [],
  bubbles: {},
  playersNow: null,
  isInZone: false,
};

export const useGame = create<GameState>()(() => initialState);

export function resetGame(error: string | null = null): void {
  useGame.setState({ ...initialState, error });
}

let nextLineId = 1;

export function addChatLine(entry: ChatEntry): ChatLine {
  const line: ChatLine = { ...entry, id: nextLineId };
  nextLineId += 1;
  useGame.setState(({ chat, bubbles }) => ({
    chat: [...chat, line].slice(-MAX_CHAT_LINES),
    bubbles: { ...bubbles, [entry.senderId]: line },
  }));
  return line;
}

/** Removes a bubble, unless the rider has said something newer meanwhile. */
export function expireBubble(line: ChatLine): void {
  useGame.setState(({ bubbles }) => {
    if (bubbles[line.senderId]?.id !== line.id) return {};
    const { [line.senderId]: _expired, ...rest } = bubbles;
    return { bubbles: rest };
  });
}
