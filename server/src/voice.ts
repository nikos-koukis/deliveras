import { logger } from '@colyseus/core';
import {
  MAX_SDP_LENGTH,
  VoiceSignalKind,
  type VoiceAccess,
  type VoiceServer,
  type VoiceSignal,
} from '@deliveras/shared';
import { parseField } from './movement.ts';

const RELAY_API = 'https://rtc.live.cloudflare.com/v1/turn/keys';
/** Longer than any shift: a relay hangs up when the password that opened it expires. */
const PASSWORD_SECONDS = 24 * 60 * 60;
/** Everyone who asks within this time gets the same password. */
const REUSE_MS = 60 * 60 * 1000;
/** After a failure, riders who keep asking must not flood the relay. */
const RETRY_MS = 30_000;
const ANSWER_LIMIT_MS = 5_000;
/** One fast way in, and one that looks like an ordinary website for networks that block it. More only slow browsers down. */
const USED_ADDRESSES = /^turn:.+:3478\?transport=udp$|^turns:.+:443\?transport=tcp$/;

export interface VoiceSetup {
  /** Both come from the same TURN key at Cloudflare. */
  keyId?: string;
  keyToken?: string;
  /** For development: without a relay, riders connect straight to each other and see each other's address. */
  isDirectAllowed: boolean;
}

/**
 * Returns the function that lets a rider into the voice chat. It answers `null` when there is no relay, because
 * riders must not see each other's address and most phones could not connect without one.
 */
export function createVoiceAccess({ keyId, keyToken, isDirectAllowed }: VoiceSetup): () => Promise<VoiceAccess | null> {
  if (!keyId || !keyToken) {
    if (!isDirectAllowed) logger.warn('[deliveras] voice is off: TURN_KEY_ID and TURN_KEY_API_TOKEN are not both set');
    return () => Promise.resolve(isDirectAllowed ? { iceServers: [], isRelayed: false } : null);
  }
  let latest: Promise<VoiceAccess | null> = Promise.resolve(null);
  let renewAt = -Infinity;
  return () => {
    if (performance.now() >= renewAt) {
      renewAt = performance.now() + REUSE_MS;
      latest = askRelay(keyId, keyToken).then((access) => {
        if (!access) renewAt = performance.now() + RETRY_MS;
        return access;
      });
    }
    return latest;
  };
}

async function askRelay(keyId: string, keyToken: string): Promise<VoiceAccess | null> {
  try {
    const response = await fetch(`${RELAY_API}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${keyToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: PASSWORD_SECONDS }),
      redirect: 'error',
      signal: AbortSignal.timeout(ANSWER_LIMIT_MS),
    });
    const iceServers = response.ok ? parseRelays(await response.json()) : [];
    if (iceServers.length > 0) return { iceServers, isRelayed: true };
    logger.warn(`[deliveras] no voice: the relay answered ${response.status} without a usable address`);
  } catch (error) {
    // Not the message: for a key that was pasted wrong it contains the key.
    logger.warn(`[deliveras] no voice: asking the relay failed (${error instanceof Error ? error.name : 'unknown'})`);
  }
  return null;
}

function parseRelays(answer: unknown): VoiceServer[] {
  const servers = parseField(answer, 'iceServers');
  if (!Array.isArray(servers)) return [];
  return servers.flatMap((server: unknown) => {
    const [urls, username, credential] = ['urls', 'username', 'credential'].map((field) => parseField(server, field));
    // Those without a password only tell a rider their own address, which nobody here needs.
    if (!Array.isArray(urls) || typeof username !== 'string' || typeof credential !== 'string') return [];
    const known = urls.filter((url): url is string => typeof url === 'string');
    const used = known.filter((url) => USED_ADDRESSES.test(url));
    return known.length > 0 ? [{ urls: used.length > 0 ? used : known, username, credential }] : [];
  });
}

/** Untrusted message → signal, or `null` when it is malformed. The browser of the receiver checks the text itself. */
export function parseVoiceSignal(message: unknown): VoiceSignal | null {
  const [riderId, kind, sdp] = ['riderId', 'kind', 'sdp'].map((field) => parseField(message, field));
  if (typeof riderId !== 'string' || typeof sdp !== 'string' || sdp.length > MAX_SDP_LENGTH) return null;
  if (kind !== VoiceSignalKind.Offer && kind !== VoiceSignalKind.Answer) return null;
  return { riderId, kind, sdp };
}
