/** A rider hears, and is heard by, at most this many others: the nearest ones. */
export const MAX_VOICES = 8;
/** Longer than any browser needs to describe one microphone, in characters. */
export const MAX_SDP_LENGTH = 10_000;

/** Same shape as the browser's own `RTCIceServer`. */
export interface VoiceServer {
  urls: string[];
  username: string;
  credential: string;
}

/** What a page needs before it can speak or listen. */
export interface VoiceAccess {
  iceServers: VoiceServer[];
  /** All sound goes through the relay. Without one, riders connect to each other and see each other's address. */
  isRelayed: boolean;
}

export const VoiceSignalKind = { Offer: 'offer', Answer: 'answer' } as const;
export type VoiceSignalKind = (typeof VoiceSignalKind)[keyof typeof VoiceSignalKind];

/** One half of the handshake: a speaker offers, a listener answers. The sound itself never touches the server. */
export interface VoiceSignal {
  /** The receiver on the way to the server, the sender on the way out of it. */
  riderId: string;
  kind: VoiceSignalKind;
  sdp: string;
}
