import type { VoiceAccess, VoiceSignal } from './voice.js';

/** Messages a client may send to the room. */
export const ClientMessage = {
  Move: 'move',
  Accept: 'accept',
  Interact: 'interact',
  Crash: 'crash',
  Honk: 'honk',
  /** Asks for a `VoiceAccess` again, after the one on joining was `null`. */
  VoiceAccess: 'voice-access',
  VoiceSignal: 'voice-signal',
} as const;
export type ClientMessage = (typeof ClientMessage)[keyof typeof ClientMessage];

/** Messages the room may send to a client. */
export const ServerMessage = {
  /** The server refused a move; the client must snap back to this pose. */
  Correction: 'correction',
  /** Bytes from `encodeTraffic`: every moving car and the city clock. */
  Traffic: 'traffic',
  /** Sent to every rider who joins. */
  VoiceAccess: 'voice-access',
  VoiceSignal: 'voice-signal',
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

export interface ClientPayloads {
  [ClientMessage.Move]: MovePayload;
  [ClientMessage.Accept]: undefined;
  [ClientMessage.Interact]: undefined;
  [ClientMessage.Crash]: CrashPayload;
  [ClientMessage.Honk]: undefined;
  [ClientMessage.VoiceAccess]: undefined;
  [ClientMessage.VoiceSignal]: VoiceSignal;
}

export interface ServerPayloads {
  [ServerMessage.Correction]: Pose;
  [ServerMessage.Traffic]: Uint8Array;
  /** `null` when there is no relay to talk through. */
  [ServerMessage.VoiceAccess]: VoiceAccess | null;
  [ServerMessage.VoiceSignal]: VoiceSignal;
}
