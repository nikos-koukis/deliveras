import { Client, type Room } from '@colyseus/sdk';
import {
  ClientMessage,
  decodeTraffic,
  DEFAULT_SERVER_PORT,
  OrderStatus,
  PLAYERS_PATH,
  ROOM_NAME,
  ServerMessage,
  type ClientPayloads,
  type JoinOptions,
  type Order,
  type PlayersNow,
  type PlayerState,
  type Pose,
  type VoiceAccess,
  type VoiceSignal,
} from '@deliveras/shared';
import { playHorn, playOfferPing } from '../audio/sounds.ts';
import { el } from '../i18n/el.ts';
import { clearTraffic, pushTraffic } from '../game/traffic/traffic-view.ts';
import { syncClock } from '../state/city-time.ts';
import { Phase, resetGame, useGame, type RiderInfo } from '../state/game-store.ts';
import { live } from '../state/live.ts';
import { VoiceChat } from '../voice/voice-chat.ts';
import { createDelayMeter } from './delay.ts';

/** What the room state looks like once decoded: the shared types, in a map. */
interface RoomState {
  players: ReadonlyMap<string, PlayerState>;
}

const serverUrl = (): string =>
  import.meta.env.VITE_SERVER_URL ??
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${DEFAULT_SERVER_PORT}`;

/**
 * Asks how many people play. The first call also wakes the server: a free host puts it to sleep when nobody
 * plays, and waking takes about a minute. A server that is really down is reported when the shift starts.
 */
export async function askWhoPlays(): Promise<void> {
  let playersNow: number | null = null;
  try {
    const response = await fetch(new URL(PLAYERS_PATH, serverUrl().replace(/^ws/, 'http')));
    const { players } = (await response.json()) as Partial<PlayersNow>;
    if (typeof players === 'number') playersNow = players;
  } catch {
    // Then the start form simply does not say.
  }
  useGame.setState({ playersNow });
}

let room: Room<unknown, RoomState> | null = null;
let voices: VoiceChat | null = null;
let delayMeter: ReturnType<typeof createDelayMeter> | null = null;

/** Joins the shared city. Progress and failures are reported through the store. */
export async function startShift(options: JoinOptions): Promise<void> {
  if (useGame.getState().phase !== Phase.Landing) return;
  useGame.setState({ phase: Phase.Connecting, error: null });
  try {
    const joined = (await new Client(serverUrl()).joinOrCreate(ROOM_NAME, options)) as Room<unknown, RoomState>;
    room = joined;
    delayMeter = createDelayMeter(joined);
    const voiceChat = new VoiceChat({
      askAccess: () => send(ClientMessage.VoiceAccess),
      signal: (signal) => send(ClientMessage.VoiceSignal, signal),
    });
    voices = voiceChat;
    joined.onMessage(ServerMessage.VoiceAccess, (access: VoiceAccess | null) => voiceChat.receiveAccess(access));
    joined.onMessage(ServerMessage.VoiceSignal, (signal: VoiceSignal) => voiceChat.receiveSignal(signal));
    joined.onMessage(ServerMessage.Correction, (pose: Pose) => {
      live.correction = pose;
    });
    joined.onMessage(ServerMessage.Traffic, (bytes: Uint8Array) => {
      const frame = decodeTraffic(bytes);
      syncClock(frame.clock);
      pushTraffic(frame);
    });
    joined.onStateChange((state) => applyState(joined.sessionId, state));
    joined.onDrop(() => useGame.setState({ isReconnecting: true }));
    joined.onReconnect(() => {
      // The answer to an open question was lost with the old connection.
      delayMeter = createDelayMeter(joined);
      useGame.setState({ isReconnecting: false });
    });
    joined.onLeave(() => {
      room = null;
      voices = null;
      delayMeter = null;
      voiceChat.leave();
      live.others.clear();
      live.honkedAt.clear();
      clearTraffic();
      resetGame(el.shiftEnded);
    });
  } catch (error) {
    console.error('Could not join the room', error);
    room = null;
    resetGame(el.connectError);
  }
}

export function send<Type extends ClientMessage>(
  type: Type,
  ...payload: ClientPayloads[Type] extends undefined ? [] : [ClientPayloads[Type]]
): void {
  if (!room || useGame.getState().isReconnecting) return;
  room.send(type, payload[0]);
}

/** Milliseconds to the server and back, or `null` without a connection. Call it about once a second. */
export function askDelay(): number | null {
  return useGame.getState().isReconnecting ? null : (delayMeter?.() ?? null);
}

/** E does the one thing that makes sense right now. The server checks it again. */
export function interact(): void {
  const { status } = useGame.getState().order;
  send(status === OrderStatus.OfferReceived ? ClientMessage.Accept : ClientMessage.Interact);
}

/** One tap opens the microphone, the next one closes it. */
export function toggleMic(): void {
  void voices?.toggleMic();
}

/** Long enough for the horn to fall silent, short enough for a quick double honk. */
const HONK_REPEAT_MS = 350;

export function honk(): void {
  const { me } = useGame.getState();
  const now = performance.now();
  if (!me || now - (live.honkedAt.get(me.id) ?? -Infinity) < HONK_REPEAT_MS) return;
  live.honkedAt.set(me.id, now);
  playHorn(0);
  send(ClientMessage.Honk);
}

/** Copies one server snapshot into `live` (positions) and the store (everything the HUD shows). */
function applyState(myId: string, state: RoomState): void {
  const store = useGame.getState();
  const seen = new Set<string>();
  let others = store.others;
  const clock = performance.now();

  for (const [id, player] of state.players) {
    if (id === myId) {
      applyMyState(id, player);
      continue;
    }
    seen.add(id);
    live.others.set(id, { x: player.x, z: player.z, rotY: player.rotY, speed: player.speed, clock });
    // The server leaves it on for one update only, so this is one honk.
    if (player.isHonking) {
      live.honkedAt.set(id, clock);
      playHorn(Math.hypot(player.x - live.me.x, player.z - live.me.z));
    }
    if (!others[id]) others = { ...others, [id]: toRiderInfo(id, player) };
  }

  const gone = Object.keys(others).filter((id) => !seen.has(id));
  if (gone.length > 0) {
    others = Object.fromEntries(Object.entries(others).filter(([id]) => seen.has(id)));
    for (const id of gone) {
      live.others.delete(id);
      live.honkedAt.delete(id);
    }
  }
  if (others !== store.others) useGame.setState({ others });
}

function applyMyState(id: string, player: PlayerState): void {
  const { phase, order, walletCents, deliveries } = useGame.getState();
  if (phase !== Phase.Riding) {
    const spawn = { x: player.x, z: player.z, rotY: player.rotY };
    Object.assign(live.me, spawn, { speed: 0 });
    useGame.setState({ phase: Phase.Riding, me: toRiderInfo(id, player), spawn });
  }
  if (player.walletCents !== walletCents || player.deliveries !== deliveries) {
    useGame.setState({ walletCents: player.walletCents, deliveries: player.deliveries });
  }
  const next = copyOrder(player.order);
  if (!isSameOrder(order, next)) {
    if (next.status === OrderStatus.OfferReceived && order.status !== OrderStatus.OfferReceived) playOfferPing();
    useGame.setState({ order: next });
  }
}

const toRiderInfo = (id: string, { nickname, color }: PlayerState): RiderInfo => ({ id, nickname, color });

/** Colyseus mutates its objects in place, so React needs a plain copy to notice changes. */
function copyOrder(order: Order): Order {
  const { status, shopId, houseId, heat, integrity, basePayCents, tipCents, offerSecondsLeft } = order;
  return { status, shopId, houseId, heat, integrity, basePayCents, tipCents, offerSecondsLeft };
}

function isSameOrder(a: Order, b: Order): boolean {
  return (Object.keys(b) as Array<keyof Order>).every((key) => a[key] === b[key]);
}
