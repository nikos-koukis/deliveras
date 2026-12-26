import type { VoiceAccess, VoiceSignal } from '@deliveras/shared';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const ACCESS: VoiceAccess = { iceServers: [], isRelayed: true };

class FakeTrack extends EventTarget {
  isStopped = false;
  stop(): void {
    this.isStopped = true;
  }
}

/** Remembers what it was told; connecting for real is tried out in browsers. */
class FakePeer extends EventTarget {
  static made: FakePeer[] = [];
  connectionState = 'new';
  localDescription: { sdp: string } | null = null;
  heard: Array<FakeTrack | null> = [];
  isClosed = false;
  config: RTCConfiguration;
  constructor(config: RTCConfiguration) {
    super();
    this.config = config;
    FakePeer.made.push(this);
  }
  addTransceiver(track: FakeTrack): object {
    this.heard.push(track);
    return { sender: { replaceTrack: (next: FakeTrack | null) => Promise.resolve(this.heard.push(next)) } };
  }
  setLocalDescription(): Promise<void> {
    this.localDescription = { sdp: 'v=0' };
    // Every address has been found.
    setTimeout(() => this.dispatchEvent(Object.assign(new Event('icecandidate'), { candidate: null })));
    return Promise.resolve();
  }
  setRemoteDescription(): Promise<void> {
    return Promise.resolve();
  }
  close(): void {
    this.isClosed = true;
  }
}

/** Late, because the modules it brings along ask the browser for preferences right away. */
async function startShift(offer: VoiceAccess | null | 'nothing', others: string[] = []) {
  const { VoiceChat } = await import('./voice-chat.ts');
  const { useVoice } = await import('../state/voice.ts');
  const { live } = await import('../state/live.ts');
  live.others.clear();
  for (const id of others) live.others.set(id, { x: 0, z: 0, rotY: 0, speed: 0, clock: 0 });
  const sent: VoiceSignal[] = [];
  const askAccess = vi.fn();
  const chat = new VoiceChat({ askAccess, signal: (signal) => sent.push(signal) });
  if (offer !== 'nothing') chat.receiveAccess(offer);
  return { chat, sent, askAccess, others: live.others, state: () => useVoice.getState() };
}

describe('the microphone', () => {
  let page: EventTarget & { hidden: boolean };
  let tracks: FakeTrack[];
  const getUserMedia = vi.fn<() => Promise<object>>();

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    tracks = [];
    FakePeer.made = [];
    page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('document', page);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal('RTCPeerConnection', FakePeer);
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.spyOn(console, 'warn').mockReturnValue(undefined);
    getUserMedia.mockReset().mockImplementation(() => {
      const track = new FakeTrack();
      tracks.push(track);
      return Promise.resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const settle = (): Promise<unknown> => vi.advanceTimersByTimeAsync(50);

  it('stays closed until it is tapped, then calls everyone through the relay', async () => {
    const { chat, sent, state } = await startShift(ACCESS, ['maria', 'nikos']);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(FakePeer.made).toHaveLength(0);

    void chat.toggleMic();
    await settle();
    expect(state().mic).toBe('open');
    expect(sent.map(({ riderId, kind }) => [riderId, kind])).toEqual([
      ['maria', 'offer'],
      ['nikos', 'offer'],
    ]);
    expect(FakePeer.made.every(({ config }) => config.iceTransportPolicy === 'relay')).toBe(true);
    chat.leave();
  });

  it('is let go when it closes, but the connections stay for the next word', async () => {
    const { chat, state } = await startShift(ACCESS, ['maria']);
    void chat.toggleMic();
    await settle();
    void chat.toggleMic();
    await settle();
    expect(state().mic).toBe('closed');
    expect(tracks[0]!.isStopped).toBe(true);
    void chat.toggleMic();
    await settle();
    expect(FakePeer.made).toHaveLength(1);
    expect(FakePeer.made[0]!.heard).toEqual([tracks[0], null, tracks[1]]);
    expect(FakePeer.made[0]!.isClosed).toBe(false);
    chat.leave();
  });

  it('does not open after all when the rider changes their mind while the browser asks', async () => {
    const { chat, state } = await startShift(ACCESS, ['maria']);
    let allow = (): void => undefined;
    const track = new FakeTrack();
    getUserMedia.mockReturnValueOnce(
      new Promise((resolve) => {
        allow = () => resolve({ getTracks: () => [track], getAudioTracks: () => [track] });
      }),
    );
    void chat.toggleMic();
    await settle();
    expect(state().mic).toBe('opening');
    void chat.toggleMic();
    allow();
    await settle();
    expect(state().mic).toBe('closed');
    expect(track.isStopped).toBe(true);
    expect(FakePeer.made).toHaveLength(0);
    chat.leave();
  });

  it.each([
    ['the end of the shift', (chat: { leave: () => void }) => chat.leave()],
    ['putting the phone away', () => page.dispatchEvent(new Event('visibilitychange'))],
    ['pulling the plug', () => tracks[0]!.dispatchEvent(new Event('ended'))],
  ])('is closed by %s', async (_, happen) => {
    const { chat, state } = await startShift(ACCESS, ['maria']);
    void chat.toggleMic();
    await settle();
    page.hidden = true;
    happen(chat);
    expect(state().mic).toBe('closed');
    expect(tracks[0]!.isStopped).toBe(true);
    chat.leave();
    expect(FakePeer.made.every(({ isClosed }) => isClosed)).toBe(true);
  });

  it.each([
    ['denied', new DOMException('no', 'NotAllowedError')],
    ['missing', new DOMException('no', 'NotFoundError')],
    ['missing', new TypeError('mediaDevices is undefined')],
  ])('says that it is %s', async (problem, error) => {
    const { chat, state } = await startShift(ACCESS);
    getUserMedia.mockRejectedValueOnce(error);
    void chat.toggleMic();
    await settle();
    expect(state()).toMatchObject({ mic: 'closed', problem });
    chat.leave();
    expect(state().problem).toBeNull();
  });

  it('is not even asked for without a relay, but may work on the next try', async () => {
    const { chat, askAccess, state } = await startShift(null);
    askAccess.mockImplementationOnce(() => chat.receiveAccess(null));
    void chat.toggleMic();
    await settle();
    expect(state()).toMatchObject({ mic: 'closed', problem: 'noVoice' });
    expect(getUserMedia).not.toHaveBeenCalled();

    askAccess.mockImplementationOnce(() => chat.receiveAccess(ACCESS));
    void chat.toggleMic();
    await settle();
    expect(state()).toMatchObject({ mic: 'open', problem: null });
    chat.leave();
  });

  it('never mentions voice to a server that did not offer it', async () => {
    const { chat, sent, askAccess, state } = await startShift('nothing', ['maria']);
    void chat.toggleMic();
    await vi.advanceTimersByTimeAsync(20_000);
    void chat.toggleMic();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(state()).toMatchObject({ mic: 'closed', problem: 'noVoice' });
    expect(askAccess).not.toHaveBeenCalled();
    expect(sent).toHaveLength(0);
    chat.leave();
  });

  it('forgets riders who leave, and calls again when a connection breaks', async () => {
    const { chat, sent, others } = await startShift(ACCESS, ['maria', 'nikos']);
    void chat.toggleMic();
    await settle();
    const [toMaria, toNikos] = FakePeer.made;
    toNikos!.connectionState = 'connected';
    others.delete('maria');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(toMaria!.isClosed).toBe(true);
    expect(toNikos!.isClosed).toBe(false);
    expect(sent).toHaveLength(2);

    toNikos!.connectionState = 'failed';
    await vi.advanceTimersByTimeAsync(15_000);
    expect(toNikos!.isClosed).toBe(true);
    expect(sent.slice(2).map(({ riderId }) => riderId)).toEqual(['nikos']);
    chat.leave();
  });
});
