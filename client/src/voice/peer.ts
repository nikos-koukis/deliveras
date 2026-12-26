import type { VoiceAccess } from '@deliveras/shared';

/** Addresses that work turn up one after the other. The first one is waited for this long, the rest this much more. */
const FIRST_ADDRESS_MS = 5_000;
const MORE_ADDRESSES_MS = 500;
/** How loud speech is at least, and how long a pause between two words lasts at most (ms). */
const SPEECH = { level: 0.012, pause: 450 } as const;

export function openPeer({ iceServers, isRelayed }: VoiceAccess): RTCPeerConnection {
  return new RTCPeerConnection({ iceServers, iceTransportPolicy: isRelayed ? 'relay' : 'all' });
}

/** Our half of the handshake, in one piece: addresses and all. */
export async function describeSelf(peer: RTCPeerConnection): Promise<string> {
  await peer.setLocalDescription();
  await new Promise<void>((resolve) => {
    setTimeout(resolve, FIRST_ADDRESS_MS);
    peer.addEventListener('icecandidate', ({ candidate }) => {
      if (candidate) setTimeout(resolve, MORE_ADDRESSES_MS);
      else resolve();
    });
  });
  return tidySdp(peer.localDescription?.sdp ?? '');
}

/**
 * Asks the speaker to send nothing while they are silent. Also blanks the address behind a relay, which not
 * every browser leaves out by itself.
 */
export function tidySdp(sdp: string): string {
  return sdp
    .replace(/useinbandfec=1(?!;usedtx)/g, 'useinbandfec=1;usedtx=1')
    .replace(/ raddr \S+ rport \d+/g, ' raddr 0.0.0.0 rport 0');
}

export interface Meter {
  isSpeaking: () => boolean;
  stop: () => void;
}

/** Listens along without playing anything. Null in a browser without sound. */
export function measure(audio: AudioContext | null, stream: MediaStream): Meter | null {
  if (!audio) return null;
  const source = audio.createMediaStreamSource(stream);
  const analyser = new AnalyserNode(audio, { fftSize: 1024 });
  source.connect(analyser);
  const wave = new Float32Array(analyser.fftSize);
  let spokeAt = -Infinity;
  return {
    isSpeaking: () => {
      analyser.getFloatTimeDomainData(wave);
      const now = performance.now();
      const power = wave.reduce((sum, value) => sum + value ** 2, 0) / wave.length;
      if (Math.sqrt(power) > SPEECH.level) spokeAt = now;
      return now - spokeAt < SPEECH.pause;
    },
    stop: () => source.disconnect(),
  };
}
