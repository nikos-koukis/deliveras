import type { ChatEntry } from './chat.js';

/** Messages a client may send to the room. */
export const ClientMessage = {
  Move: 'move',
  Accept: 'accept',
  Interact: 'interact',
  Crash: 'crash',
  Honk: 'honk',
  Chat: 'chat',
  Shoutout: 'shoutout',
} as const;
export type ClientMessage = (typeof ClientMessage)[keyof typeof ClientMessage];

/** Messages the room may send to a client. */
export const ServerMessage = {
  Chat: 'chat',
  /** The server refused a move; the client must snap back to this pose. */
  Correction: 'correction',
  /** Bytes from `encodeTraffic`: every moving car and the city clock. */
  Traffic: 'traffic',
} as const;
export type ServerMessage = (typeof ServerMessage)[keyof typeof ServerMessage];

export interface Pose {
  x: number;
  z: number;
  rotY: number;
}

export interface MovePayload extends Pose {
  speed: number;
}

export interface CrashPayload {
  /** Speed lost in the impact, in metres per second. */
  impact: number;
}

export interface ChatPayload {
  text: string;
}

export interface ShoutoutPayload {
  index: number;
}

export interface ClientPayloads {
  [ClientMessage.Move]: MovePayload;
  [ClientMessage.Accept]: undefined;
  [ClientMessage.Interact]: undefined;
  [ClientMessage.Crash]: CrashPayload;
  [ClientMessage.Honk]: undefined;
  [ClientMessage.Chat]: ChatPayload;
  [ClientMessage.Shoutout]: ShoutoutPayload;
}

export interface ServerPayloads {
  [ServerMessage.Chat]: ChatEntry;
  [ServerMessage.Correction]: Pose;
  [ServerMessage.Traffic]: Uint8Array;
}
