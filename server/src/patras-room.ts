import { CloseCode, Room, type Client } from '@colyseus/core';
import {
  ClientMessage,
  DEFAULT_NICKNAME,
  DEFAULT_SCOOTER_COLOR,
  distance,
  encodeTraffic,
  isScooterColor,
  MAX_RIDERS_PER_ROOM,
  MAX_VOICES,
  sanitizeNickname,
  ServerMessage,
  SYNC_RATE_HZ,
  TRAFFIC_RATE_HZ,
  type ServerPayloads,
  type SpawnPoint,
  type VoiceAccess,
} from '@deliveras/shared';
import { loadCity, type City } from './city.ts';
import { createDispatcher, type Dispatcher } from './dispatcher.ts';
import { MovementBudget, parseField, parseImpact, parseMove } from './movement.ts';
import { OrderMachine, type OrderTuning } from './order-machine.ts';
import { PatrasState, PlayerSchema } from './state.ts';
import { Traffic } from './traffic.ts';
import { createVoiceAccess, parseVoiceSignal } from './voice.ts';

const ORDER_TICK_MS = 100;
/** Enough to fill the main streets without jams. */
const CAR_COUNT = 180;
/** Less than riders wait between two honks, because the network can bring two closer together. */
const HONK_COOLDOWN_MS = 200;
const RECONNECT_SECONDS = 20;
/** Metres. A starting place with a rider this close by is taken. */
const SPAWN_ROOM = 2;
/** Metres. Nobody stops exactly in line, and riders who share a place can still be told apart. */
const SPAWN_SCATTER = 0.8;
/** Moves plus a generous margin for everything else. Beyond this it is a flood. */
const MAX_MESSAGES_PER_SECOND = SYNC_RATE_HZ * 3;
/** Voice signals are long. This is a greeting to and from every voice, twice over; the rest is dropped. */
const VOICE_SIGNALS = { most: MAX_VOICES * 4, everyMs: 10_000 } as const;

type RiderClient = Client<{ messages: ServerPayloads }>;

/** Server-only companion of a synced player. */
interface Rider {
  player: PlayerSchema;
  orders: OrderMachine;
  movement: MovementBudget;
  lastHonkAt: number;
  /** How many voice signals were sent since when. */
  voiceSignals: { count: number; since: number };
}

/** Set by the server when it defines the room; never by clients. */
export interface PatrasRoomConfig {
  city: City;
  dispatch: Dispatcher;
  tuning?: OrderTuning;
  /** Lets a rider into the voice chat; `null` when there is none. */
  voice: () => Promise<VoiceAccess | null>;
}

let defaultConfig: PatrasRoomConfig | undefined;

function getDefaultConfig(): PatrasRoomConfig {
  if (!defaultConfig) {
    const city = loadCity();
    const voice = createVoiceAccess({
      keyId: process.env.TURN_KEY_ID,
      keyToken: process.env.TURN_KEY_API_TOKEN,
      // Only `npm run dev` passes it, so a host that forgets the keys has no voice instead of an unsafe one.
      isDirectAllowed: process.argv.includes('--direct-voice'),
    });
    defaultConfig = { city, dispatch: createDispatcher(city), voice };
  }
  return defaultConfig;
}

export class PatrasRoom extends Room<{ state: PatrasState; client: RiderClient }> {
  override maxClients = MAX_RIDERS_PER_ROOM;
  override maxMessagesPerSecond = MAX_MESSAGES_PER_SECOND;
  override patchRate = 1000 / SYNC_RATE_HZ;
  override state = new PatrasState();

  private readonly riders = new Map<string, Rider>();

  /** Overridden in tests to use a tiny city and fast timings. */
  protected get config(): PatrasRoomConfig {
    return getDefaultConfig();
  }

  override onCreate(): void {
    const handlers: Record<ClientMessage, (client: RiderClient, rider: Rider, message: unknown) => void> = {
      [ClientMessage.Move]: (client, rider, message) => this.move(client, rider, message),
      [ClientMessage.Accept]: (_, rider) => rider.orders.accept(performance.now()),
      [ClientMessage.Interact]: (_, rider) => this.interact(rider),
      [ClientMessage.Crash]: (_, rider, message) => rider.orders.crash(performance.now(), parseImpact(message)),
      [ClientMessage.Honk]: (_, rider) => this.honk(rider),
      [ClientMessage.VoiceAccess]: (client) => void this.letIntoVoice(client),
      [ClientMessage.VoiceSignal]: (client, rider, message) => this.passVoiceSignal(client, rider, message),
    };
    for (const [type, handle] of Object.entries(handlers)) {
      this.onMessage(type, (client: RiderClient, message: unknown) => {
        const rider = this.riders.get(client.sessionId);
        if (rider) handle(client, rider, message);
      });
    }
    this.setTimestep(() => {
      const now = performance.now();
      for (const { orders } of this.riders.values()) orders.tick(now);
    }, ORDER_TICK_MS);

    const traffic = new Traffic(this.config.city.lanes, CAR_COUNT);
    this.clock.setInterval(() => {
      // Wall-clock time, so the hour of the day survives a restart and is the same in every room.
      const clock = Date.now();
      const riders = [...this.riders.values()].map(({ player }) => player);
      traffic.step(1 / TRAFFIC_RATE_HZ, clock, riders);
      this.broadcastBytes(ServerMessage.Traffic, encodeTraffic({ clock, cars: traffic.poses() }), {});
    }, 1000 / TRAFFIC_RATE_HZ);
  }

  /** The first place that is free. When all are taken, riders share them in turn. */
  private pickSpawn(spawns: readonly SpawnPoint[]): SpawnPoint {
    const riders = [...this.riders.values()].map(({ player }) => player);
    const isFree = ({ at }: SpawnPoint): boolean =>
      riders.every(({ x, z }) => distance(at[0], at[1], x, z) > SPAWN_ROOM);
    return spawns.find(isFree) ?? spawns[riders.length % spawns.length]!;
  }

  override onJoin(client: RiderClient, options: unknown): void {
    const { city, dispatch, tuning } = this.config;
    const now = performance.now();
    const spawn = this.pickSpawn(city.spawns);
    const color = parseField(options, 'color');
    const player = new PlayerSchema();
    player.x = spawn.at[0] + (Math.random() - 0.5) * SPAWN_SCATTER;
    player.z = spawn.at[1] + (Math.random() - 0.5) * SPAWN_SCATTER;
    player.rotY = spawn.rotY;
    player.nickname = sanitizeNickname(parseField(options, 'nickname')) ?? DEFAULT_NICKNAME;
    player.color = isScooterColor(color) ? color : DEFAULT_SCOOTER_COLOR;

    this.riders.set(client.sessionId, {
      player,
      orders: new OrderMachine({ order: player.order, dispatch, zones: city.zones, now, tuning }),
      movement: new MovementBudget(now),
      lastHonkAt: -Infinity,
      voiceSignals: { count: 0, since: now },
    });
    this.state.players.set(client.sessionId, player);
    void this.letIntoVoice(client);
  }

  /** Connection lost without leaving: keep the shift (and the wallet) for a short while. */
  override onDrop(client: RiderClient, code?: number): void {
    // The tab was closed or reloaded. Nobody is coming back, so do not leave a ghost scooter behind.
    if (code === CloseCode.GOING_AWAY) return;
    void this.allowReconnection(client, RECONNECT_SECONDS);
  }

  override onLeave(client: RiderClient): void {
    this.riders.delete(client.sessionId);
    this.state.players.delete(client.sessionId);
  }

  private move(client: RiderClient, { player, movement }: Rider, message: unknown): void {
    const next = parseMove(message, this.config.city.bounds);
    if (!next) return;
    if (!movement.spend(performance.now(), player.x, player.z, next.x, next.z)) {
      client.send(ServerMessage.Correction, { x: player.x, z: player.z, rotY: player.rotY });
      return;
    }
    player.x = next.x;
    player.z = next.z;
    player.rotY = next.rotY;
    player.speed = next.speed;
  }

  private interact({ player, orders }: Rider): void {
    const earnedCents = orders.interact(performance.now(), player.x, player.z);
    if (earnedCents === 0) return;
    player.walletCents += earnedCents;
    player.deliveries += 1;
  }

  private honk(rider: Rider): void {
    const now = performance.now();
    if (now - rider.lastHonkAt < HONK_COOLDOWN_MS) return;
    rider.lastHonkAt = now;
    rider.player.isHonking = true;
  }

  /** Every honk is on for exactly one update, so the others can tell two quick ones apart. */
  override broadcastPatch(): boolean {
    const hasChanges = super.broadcastPatch();
    for (const { player } of this.riders.values()) player.isHonking = false;
    return hasChanges;
  }

  private async letIntoVoice(client: RiderClient): Promise<void> {
    client.send(ServerMessage.VoiceAccess, await this.config.voice());
  }

  /** Two riders arrange their connection through the server. The sound itself does not pass here. */
  private passVoiceSignal(client: RiderClient, { voiceSignals }: Rider, message: unknown): void {
    const signal = parseVoiceSignal(message);
    const receiver = signal && this.clients.getById(signal.riderId);
    if (!receiver || receiver === client) return;
    const now = performance.now();
    if (now - voiceSignals.since > VOICE_SIGNALS.everyMs) Object.assign(voiceSignals, { count: 0, since: now });
    voiceSignals.count += 1;
    if (voiceSignals.count > VOICE_SIGNALS.most) return;
    receiver.send(ServerMessage.VoiceSignal, { ...signal, riderId: client.sessionId });
  }
}
