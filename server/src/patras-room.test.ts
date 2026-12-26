import {
  ClientMessage,
  decodeTraffic,
  MAX_SDP_LENGTH,
  MAX_VOICES,
  ORDER_TUNING,
  OrderStatus,
  PLAYERS_PATH,
  ROOM_NAME,
  ServerMessage,
  VoiceSignalKind,
  type PlayersNow,
  type PlayerState,
  type Point,
  type Pose,
  type TrafficFrame,
  type VoiceAccess,
  type VoiceSignal,
} from '@deliveras/shared';
import { Client, type Room } from '@colyseus/sdk';
import { CloseCode, matchMaker, type Server } from '@colyseus/core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createGameServer } from './game-server.ts';
import { PatrasRoom, type PatrasRoomConfig } from './patras-room.ts';

const SHOP: Point = [0, 0];
const HOUSE: Point = [0, 12];
const FAR_AWAY: Point = [0, 200];

const VOICE: VoiceAccess = { iceServers: [], isRelayed: false };

const TEST_CONFIG: PatrasRoomConfig = {
  city: {
    shops: [],
    houses: [],
    zones: new Map([
      ['shop', SHOP],
      ['house', HOUSE],
    ]),
    spawns: [
      { at: SHOP, rotY: 0 },
      { at: [0, 20], rotY: 0 },
      { at: FAR_AWAY, rotY: 0 },
    ],
    bounds: { minX: -300, maxX: 300, minZ: -300, maxZ: 300 },
    lanes: [
      {
        points: [
          [0, 100],
          [80, 100],
        ],
        limit: 10,
        next: [1],
        junction: 0,
        signal: null,
      },
      {
        points: [
          [80, 110],
          [0, 110],
        ],
        limit: 10,
        next: [0],
        junction: 1,
        signal: null,
      },
    ],
  },
  dispatch: () => ({ shopId: 'shop', houseId: 'house', metres: 200 }),
  tuning: { ...ORDER_TUNING, firstOfferDelayMs: 0, pickedUpMs: 0 },
  voice: () => Promise.resolve(VOICE),
};

class TestRoom extends PatrasRoom {
  protected override get config(): PatrasRoomConfig {
    return TEST_CONFIG;
  }
}

interface ClientState {
  players: Map<string, PlayerState>;
}
type ClientRoom = Room<unknown, ClientState>;

let server: Server;
let endpoint: string;
const rooms: ClientRoom[] = [];

beforeAll(async () => {
  server = createGameServer(TestRoom);
  // Port 0: the OS picks a free one, so tests never collide with a running dev server.
  await server.listen(0);
  const address = (server.transport as unknown as { server: { address(): { port: number } } }).server.address();
  endpoint = `ws://localhost:${address.port}`;
});

afterEach(async () => {
  await Promise.all(rooms.splice(0).map((room) => room.leave()));
});

afterAll(() => server.gracefullyShutdown(false));

async function join(nickname: unknown, color: unknown = 'blue'): Promise<ClientRoom> {
  const room = (await new Client(endpoint).joinOrCreate(ROOM_NAME, { nickname, color })) as ClientRoom;
  rooms.push(room);
  await vi.waitFor(() => expect(me(room)).toBeDefined());
  return room;
}

const me = (room: ClientRoom): PlayerState => room.state.players?.get(room.sessionId) as PlayerState;

function recordSignals(room: ClientRoom): VoiceSignal[] {
  const signals: VoiceSignal[] = [];
  room.onMessage(ServerMessage.VoiceSignal, (signal: VoiceSignal) => signals.push(signal));
  return signals;
}

const playersAddress = (): string => endpoint.replace('ws', 'http') + PLAYERS_PATH;

async function countPlayers(): Promise<number> {
  const response = await fetch(playersAddress());
  return ((await response.json()) as PlayersNow).players;
}

/** How many honks of this rider reached the room of a listener: the client plays one for each update that has it on. */
function countHonks(listener: ClientRoom, riderId: string): () => number {
  let count = 0;
  listener.onStateChange((state) => {
    if (state.players.get(riderId)?.isHonking) count++;
  });
  return () => count;
}

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

describe('PatrasRoom', () => {
  it('syncs riders to each other and removes them when they leave', async () => {
    const maria = await join('Μαρία', 'green');
    const nikos = await join('  Νίκος  ', 'not-a-colour');
    await vi.waitFor(() => expect(maria.state.players.size).toBe(2));
    expect(maria.state.players.get(nikos.sessionId)).toMatchObject({ nickname: 'Νίκος', color: 'red' });

    const { x, z } = me(nikos);
    nikos.send(ClientMessage.Move, { x: x + 3, z, rotY: 1.5, speed: 9 });
    await vi.waitFor(() => {
      const seen = maria.state.players.get(nikos.sessionId)!;
      expect(seen.x).toBeCloseTo(x + 3, 3);
      expect(seen.speed).toBe(9);
    });

    await nikos.leave();
    await vi.waitFor(() => expect(maria.state.players.size).toBe(1));
  });

  it('starts every rider in the first place that is free, and shares places when there is none', async () => {
    const places = [SHOP, [0, 20], FAR_AWAY] as const;
    const placeOf = (room: ClientRoom): number =>
      places.findIndex(([x, z]) => Math.hypot(me(room).x - x, me(room).z - z) < 1);
    const first = await join('Α');
    const second = await join('Β');
    expect([first, second].map(placeOf)).toEqual([0, 1]);

    // The place in front is free again once its rider has left, even though one rider is still waiting.
    await first.leave();
    await vi.waitFor(() => expect(second.state.players.size).toBe(1));
    const later = [await join('Γ'), await join('Δ'), await join('Ε')];
    expect(later.map(placeOf)).toEqual([0, 2, 0]);
  });

  it('gives a default name to riders without a usable one', async () => {
    const room = await join({ evil: true });
    expect(me(room).nickname).toBe('Ντελιβεράς');
  });

  it('runs an order from offer to payout', async () => {
    const room = await join('Μαρία');
    await vi.waitFor(() => expect(me(room).order.status).toBe(OrderStatus.OfferReceived));
    room.send(ClientMessage.Accept);
    room.send(ClientMessage.Move, { x: SHOP[0], z: SHOP[1], rotY: 0, speed: 0 });
    room.send(ClientMessage.Interact);
    await vi.waitFor(() => expect(me(room).order.status).toBe(OrderStatus.HeadingToHouse));

    room.send(ClientMessage.Crash, { impact: 10 });
    await vi.waitFor(() => expect(me(room).order.integrity).toBeLessThan(100));

    room.send(ClientMessage.Move, { x: HOUSE[0], z: HOUSE[1], rotY: 0, speed: 0 });
    room.send(ClientMessage.Interact);
    await vi.waitFor(() => expect(me(room).order.status).toBe(OrderStatus.Delivered));
    const { walletCents, deliveries, order } = me(room);
    expect(deliveries).toBe(1);
    expect(walletCents).toBe(order.basePayCents + order.tipCents);
  });

  it('sends a teleporting client back to where it was', async () => {
    const room = await join('Μαρία');
    const before = { x: me(room).x, z: me(room).z };
    const corrections: Pose[] = [];
    room.onMessage(ServerMessage.Correction, (pose: Pose) => corrections.push(pose));
    room.send(ClientMessage.Move, { x: 290, z: 290, rotY: 0, speed: 0 });
    await vi.waitFor(() => expect(corrections).toHaveLength(1));
    expect(corrections[0]!.x).toBeCloseTo(before.x, 3);
    expect(me(room).x).toBeCloseTo(before.x, 3);
  });

  it('lets a rider into the voice chat', async () => {
    vi.spyOn(TEST_CONFIG, 'voice').mockResolvedValueOnce(null);
    const maria = (await new Client(endpoint).joinOrCreate(ROOM_NAME)) as ClientRoom;
    rooms.push(maria);
    const answers: Array<VoiceAccess | null> = [];
    maria.onMessage(ServerMessage.VoiceAccess, (access: VoiceAccess | null) => answers.push(access));
    // Offered on joining. There was no relay at that moment, so she asks once more.
    await vi.waitFor(() => expect(answers).toEqual([null]));
    maria.send(ClientMessage.VoiceAccess);
    await vi.waitFor(() => expect(answers).toEqual([null, VOICE]));
  });

  it('passes a voice signal to the one rider it is for, and says who it is from', async () => {
    const [maria, nikos, eleni] = [await join('Μαρία'), await join('Νίκος'), await join('Ελένη')];
    const [byMaria, byNikos, byEleni] = [recordSignals(maria), recordSignals(nikos), recordSignals(eleni)];
    // As long as they get, and pretending to be someone else.
    const sdp = 'x'.repeat(MAX_SDP_LENGTH);
    const offer = { riderId: nikos.sessionId, kind: VoiceSignalKind.Offer, sdp, senderId: eleni.sessionId };
    maria.send(ClientMessage.VoiceSignal, offer);
    await vi.waitFor(() => expect(byNikos).toHaveLength(1));
    expect(byNikos[0]).toEqual({ riderId: maria.sessionId, kind: VoiceSignalKind.Offer, sdp });

    nikos.send(ClientMessage.VoiceSignal, { riderId: maria.sessionId, kind: VoiceSignalKind.Answer, sdp: 'v=0' });
    await vi.waitFor(() => expect(byMaria).toHaveLength(1));
    expect(byMaria[0]).toEqual({ riderId: nikos.sessionId, kind: VoiceSignalKind.Answer, sdp: 'v=0' });
    expect(byEleni).toHaveLength(0);
  });

  it('does not let a rider flood another one with voice signals, or call themselves or a stranger', async () => {
    const [maria, nikos] = [await join('Μαρία'), await join('Νίκος')];
    const [byMaria, byNikos] = [recordSignals(maria), recordSignals(nikos)];
    const signal = { kind: VoiceSignalKind.Offer, sdp: 'v=0' };
    maria.send(ClientMessage.VoiceSignal, { ...signal, riderId: maria.sessionId });
    maria.send(ClientMessage.VoiceSignal, { ...signal, riderId: 'nobody' });
    for (let sent = 0; sent < 40; sent++) {
      maria.send(ClientMessage.VoiceSignal, { ...signal, riderId: nikos.sessionId });
    }
    await vi.waitFor(() => expect(byNikos.length).toBeGreaterThan(0));
    await pause(200);
    expect(byNikos).toHaveLength(MAX_VOICES * 4);
    expect(byMaria).toHaveLength(0);
    // Still in the room, and the other direction is not affected.
    nikos.send(ClientMessage.VoiceSignal, { ...signal, riderId: maria.sessionId });
    await vi.waitFor(() => expect(byMaria).toHaveLength(1));
  });

  it('lets everyone hear each of two quick honks once', async () => {
    const maria = await join('Μαρία');
    const nikos = await join('Νίκος');
    const heard = countHonks(maria, nikos.sessionId);
    // Somebody always moves in a real shift, so updates keep coming while the horn sounds.
    const { x, z } = me(maria);
    let rotY = 0;
    const turning = setInterval(() => maria.send(ClientMessage.Move, { x, z, rotY: (rotY += 0.1), speed: 0 }), 40);
    nikos.send(ClientMessage.Honk);
    await pause(350);
    nikos.send(ClientMessage.Honk);
    await pause(350);
    clearInterval(turning);
    expect(heard()).toBe(2);
    expect(maria.state.players.get(nikos.sessionId)?.isHonking).toBe(false);
  });

  it('does not let a rider lean on the horn', async () => {
    const maria = await join('Μαρία');
    const nikos = await join('Νίκος');
    const heard = countHonks(maria, nikos.sessionId);
    for (let sent = 0; sent < 10; sent++) nikos.send(ClientMessage.Honk);
    await pause(350);
    expect(heard()).toBe(1);
  });

  it('keeps the shift of a rider whose connection drops and comes back', async () => {
    const maria = await join('Μαρία');
    const nikos = await join('Νίκος');
    const { x, z } = me(nikos);
    const isBack = new Promise<void>((resolve) => nikos.onReconnect(() => resolve()));
    // The SDK only reconnects rooms that have been up for a while; do not wait for that here.
    nikos.reconnection.minUptime = 0;
    void nikos.leave(false);
    await isBack;
    expect(maria.state.players.size).toBe(2);
    expect(me(nikos)).toMatchObject({ nickname: 'Νίκος', x, z });
    expect(await countPlayers()).toBe(2);
    const heard = countHonks(maria, nikos.sessionId);
    nikos.send(ClientMessage.Honk);
    await vi.waitFor(() => expect(heard()).toBe(1));
  });

  it('removes a rider at once when they close the tab', async () => {
    const maria = await join('Μαρία');
    const nikos = await join('Νίκος');
    await vi.waitFor(() => expect(maria.state.players.size).toBe(2));
    nikos.reconnection.enabled = false;
    // Browsers close sockets with 1001 when the page goes. Page code may not send that code itself,
    // so the server starts the close and the socket echoes the code back.
    const seenByServer = matchMaker.getLocalRoomById(nikos.roomId).clients.find((c) => c.sessionId === nikos.sessionId);
    seenByServer?.leave(CloseCode.GOING_AWAY);
    rooms.splice(rooms.indexOf(nikos), 1);
    await vi.waitFor(() => expect(maria.state.players.size).toBe(1));
  });

  it('tells pages on other sites how many people play', async () => {
    const origin = 'https://page.example.com';
    const response = await fetch(playersAddress(), { headers: { Origin: origin } });
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin);
    expect(await response.json()).toEqual({ players: 0 });
    await join('Μαρία');
    const nikos = await join('Νίκος');
    expect(await countPlayers()).toBe(2);
    rooms.splice(rooms.indexOf(nikos), 1);
    await nikos.leave();
    await vi.waitFor(async () => expect(await countPlayers()).toBe(1));
  });

  it('sends the same moving cars and clock to everyone', async () => {
    const [maria, nikos] = [await join('Μαρία'), await join('Νίκος')];
    const listen = async (room: ClientRoom): Promise<TrafficFrame[]> => {
      const frames: TrafficFrame[] = [];
      room.onMessage(ServerMessage.Traffic, (bytes: Uint8Array) => frames.push(decodeTraffic(bytes)));
      await vi.waitFor(() => expect(frames.length).toBeGreaterThan(8), { timeout: 3_000 });
      return frames;
    };
    const [seenByMaria, seenByNikos] = await Promise.all([listen(maria), listen(nikos)]);
    const first = seenByMaria[0]!;
    expect(first.cars.length).toBeGreaterThan(0);
    expect(Math.abs(first.clock - Date.now())).toBeLessThan(5_000);
    expect(seenByNikos.find(({ clock }) => clock === first.clock)).toEqual(first);
    expect(seenByMaria.at(-1)!.cars).not.toEqual(first.cars);
  });

  it('survives malformed messages', async () => {
    const room = await join('Μαρία');
    const { x } = me(room);
    room.send(ClientMessage.Move, { x: 'left', z: null });
    room.send(ClientMessage.Move);
    room.send(ClientMessage.VoiceSignal, { riderId: { toString: 'x' } });
    room.send(ClientMessage.VoiceSignal);
    room.send(ClientMessage.Crash, 'boom');
    const heard = countHonks(room, room.sessionId);
    room.send(ClientMessage.Honk);
    await vi.waitFor(() => expect(heard()).toBe(1));
    expect(me(room).x).toBe(x);
  });
});
