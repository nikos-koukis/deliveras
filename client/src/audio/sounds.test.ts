import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Counts what the browser is asked for; sound itself is not under test. */
class FakeAudioContext {
  static opened = 0;
  static resumed = 0;
  constructor() {
    FakeAudioContext.opened += 1;
  }
  currentTime = 0;
  destination = {};
  decodeAudioData(): Promise<object> {
    return Promise.resolve({});
  }
  resume(): Promise<void> {
    FakeAudioContext.resumed += 1;
    return Promise.resolve();
  }
}

class FakeGainNode {
  static made: FakeGainNode[] = [];
  gain: { value: number; setTargetAtTime: (value: number) => void };
  constructor(_: unknown, { gain }: { gain: number }) {
    this.gain = { value: gain, setTargetAtTime: (value) => (this.gain.value = value) };
    FakeGainNode.made.push(this);
  }
  connect(): void {}
}

async function freshModules(): Promise<{ sounds: typeof import('./sounds.ts'); soundDone: () => number }> {
  vi.resetModules();
  const sounds = await import('./sounds.ts');
  const { useLoading } = await import('../state/loading.ts');
  return { sounds, soundDone: () => useLoading.getState().done.sound };
}

describe('sound while the city loads', () => {
  beforeEach(() => {
    FakeAudioContext.opened = 0;
    FakeAudioContext.resumed = 0;
    FakeGainNode.made = [];
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('GainNode', FakeGainNode);
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8))));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('is opened once, and the start button only wakes it up', async () => {
    const { sounds, soundDone } = await freshModules();
    expect(sounds.prepareAudio()).toBe(sounds.prepareAudio());
    await sounds.prepareAudio();
    expect(soundDone()).toBe(1);
    expect(FakeAudioContext.resumed).toBe(0);
    sounds.unlockAudio();
    expect([FakeAudioContext.opened, FakeAudioContext.resumed]).toEqual([1, 1]);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('is muted and unmuted as a whole', async () => {
    const { sounds } = await freshModules();
    const { toggleSound } = await import('../state/settings.ts');
    await sounds.prepareAudio();
    const [master] = FakeGainNode.made;
    expect(master!.gain.value).toBe(1);
    toggleSound();
    expect(master!.gain.value).toBe(0);
    toggleSound();
    expect(master!.gain.value).toBe(1);
  });

  it('does not hold up the game when the recordings are missing', async () => {
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 404 })));
    const { sounds, soundDone } = await freshModules();
    await sounds.prepareAudio();
    expect(soundDone()).toBe(1);
    expect(sounds.startEngine()).toBeNull();
    // The other sounds need no file.
    sounds.unlockAudio();
    expect(FakeAudioContext.resumed).toBe(1);
  });

  it('does not hold up the game when there is no sound at all', async () => {
    vi.stubGlobal('AudioContext', undefined);
    const { sounds, soundDone } = await freshModules();
    await sounds.prepareAudio();
    expect(soundDone()).toBe(1);
    expect(() => sounds.unlockAudio()).not.toThrow();
  });
});
