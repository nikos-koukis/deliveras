import { logger } from '@colyseus/core';
import { MAX_SDP_LENGTH, VoiceSignalKind } from '@deliveras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVoiceAccess, parseVoiceSignal } from './voice.ts';

const KEY = { keyId: 'key-id', keyToken: 'k1-secret', isDirectAllowed: false };
const PASSWORD = { username: 'user', credential: 'password' };
/** The shape that Cloudflare documents. */
const RELAY_ANSWER = {
  iceServers: [
    { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:443'] },
    {
      urls: [
        'turn:turn.cloudflare.com:3478?transport=udp',
        'turn:turn.cloudflare.com:3478?transport=tcp',
        'turns:turn.cloudflare.com:5349?transport=tcp',
        'turn:turn.cloudflare.com:443?transport=udp',
        'turn:turn.cloudflare.com:80?transport=tcp',
        'turns:turn.cloudflare.com:443?transport=tcp',
      ],
      ...PASSWORD,
    },
  ],
};
const MINUTE = 60_000;

describe('letting riders into the voice chat', () => {
  const ask = vi.fn<typeof fetch>();
  const warn = vi.spyOn(logger, 'warn');

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', ask);
    ask.mockReset().mockImplementation(() => Promise.resolve(Response.json(RELAY_ANSWER, { status: 201 })));
    warn.mockReset().mockReturnValue(undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('asks the relay for a password and passes on the two addresses that matter', async () => {
    expect(await createVoiceAccess(KEY)()).toEqual({
      isRelayed: true,
      iceServers: [
        {
          urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'],
          ...PASSWORD,
        },
      ],
    });
    const [address, request] = ask.mock.calls[0]!;
    expect(address).toBe('https://rtc.live.cloudflare.com/v1/turn/keys/key-id/credentials/generate-ice-servers');
    expect(request).toMatchObject({ method: 'POST', headers: { Authorization: 'Bearer k1-secret' } });
  });

  it('keeps whatever addresses there are if the relay ever moves', async () => {
    const urls = ['turn:relay.example.com:9000'];
    ask.mockImplementation(() => Promise.resolve(Response.json({ iceServers: [{ urls, ...PASSWORD }] })));
    expect((await createVoiceAccess(KEY)())?.iceServers).toEqual([{ urls, ...PASSWORD }]);
  });

  it('asks once an hour, no matter how many riders join', async () => {
    const letIn = createVoiceAccess(KEY);
    await Promise.all([letIn(), letIn(), letIn()]);
    vi.advanceTimersByTime(59 * MINUTE);
    await letIn();
    expect(ask).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(MINUTE);
    await letIn();
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['refuses the key', () => Promise.resolve(new Response('no', { status: 401 }))],
    ['cannot be reached', () => Promise.reject(new TypeError('Bearer k1-secret is an invalid header value'))],
    ['talks nonsense', () => Promise.resolve(Response.json({ iceServers: [null, { urls: [7], ...PASSWORD }] }))],
  ])('has no voice while the relay %s, tells nobody the key, and tries again soon', async (_, answer) => {
    ask.mockImplementationOnce(answer);
    const letIn = createVoiceAccess(KEY);
    expect(await letIn()).toBeNull();
    expect(await letIn()).toBeNull();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls.flat().join()).not.toMatch(/k1-secret|key-id/);
    vi.advanceTimersByTime(MINUTE / 2);
    expect(await letIn()).toMatchObject({ isRelayed: true });
  });

  it.each([{}, { keyId: 'key-id' }, { keyToken: 'k1-secret' }, { keyId: '', keyToken: '' }])(
    'has no voice with only %j, unless riders may connect directly',
    async (keys) => {
      expect(await createVoiceAccess({ ...keys, isDirectAllowed: false })()).toBeNull();
      expect(warn).toHaveBeenCalledTimes(1);
      expect(await createVoiceAccess({ ...keys, isDirectAllowed: true })()).toEqual({
        iceServers: [],
        isRelayed: false,
      });
      expect(ask).not.toHaveBeenCalled();
    },
  );
});

describe('checking a voice signal', () => {
  const GOOD = { riderId: 'abc', kind: VoiceSignalKind.Offer, sdp: 'v=0' };

  it('keeps the known fields and nothing else', () => {
    expect(parseVoiceSignal({ ...GOOD, isAdmin: true })).toEqual(GOOD);
    expect(parseVoiceSignal({ ...GOOD, sdp: 'x'.repeat(MAX_SDP_LENGTH) })).not.toBeNull();
  });

  it.each([
    undefined,
    'offer',
    { ...GOOD, riderId: 7 },
    { ...GOOD, kind: 'pranswer' },
    { ...GOOD, sdp: null },
    { ...GOOD, sdp: 'x'.repeat(MAX_SDP_LENGTH + 1) },
  ])('refuses a malformed one', (message) => {
    expect(parseVoiceSignal(message)).toBeNull();
  });
});
