import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Counts what the browser is asked for; sound itself is not under test. */
class FakeAudioContext {
  static opened = 0;
  static resumed = 0;
  static last: FakeAudioContext;
  state: AudioContextState = 'suspended';
  constructor() {
    FakeAudioContext.opened += 1;
    FakeAudioContext.last = this;
  }
  currentTime = 0;
  destination = {};
  decodeAudioData(): Promise<object> {
    return Promise.resolve({});
  }
  resume(): Promise<void> {
    FakeAudioContext.resumed += 1;
    this.state = 'running';
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    this.state = 'suspended';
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
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8))));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.useRealTimers();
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
    vi.useFakeTimers();
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(null, { status: 404 })));
    const { sounds, soundDone } = await freshModules();
    const prepared = sounds.prepareAudio();
    await vi.runAllTimersAsync();
    await prepared;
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

describe('sound that a phone has put to sleep', () => {
  let page: EventTarget & { hidden: boolean };
  const sound = (): AudioContextState => FakeAudioContext.last.state;
  const showPage = (isShown: boolean): void => {
    page.hidden = !isShown;
    page.dispatchEvent(new Event('visibilitychange'));
  };

  /** A shift that has just begun, on a phone or on a computer. */
  const begin = async (hasTouch: boolean): Promise<void> => {
    vi.stubGlobal('matchMedia', () => ({ matches: hasTouch }));
    const { sounds } = await freshModules();
    await sounds.prepareAudio();
    window.dispatchEvent(new Event('pointerup'));
    // Only the start button may wake it for the first time.
    expect(sound()).toBe('suspended');
    sounds.unlockAudio();
    expect(sound()).toBe('running');
  };

  beforeEach(() => {
    page = Object.assign(new EventTarget(), { hidden: false });
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('GainNode', FakeGainNode);
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', page);
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
    vi.stubGlobal('fetch', () => Promise.resolve(new Response(new ArrayBuffer(8))));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['pointerup', 'keydown'])('comes back with the next %s', async (gesture) => {
    await begin(true);
    FakeAudioContext.last.state = 'interrupted';
    window.dispatchEvent(new Event(gesture));
    expect(sound()).toBe('running');
  });

  it('is left alone while it is on', async () => {
    await begin(true);
    FakeAudioContext.resumed = 0;
    window.dispatchEvent(new Event('pointerup'));
    expect(FakeAudioContext.resumed).toBe(0);
  });

  it('tries again when the phone refuses, as it does during a call', async () => {
    await begin(true);
    FakeAudioContext.last.state = 'interrupted';
    vi.spyOn(FakeAudioContext.last, 'resume').mockRejectedValueOnce(new Error('InvalidStateError'));
    window.dispatchEvent(new Event('pointerup'));
    expect(sound()).toBe('interrupted');
    window.dispatchEvent(new Event('pointerup'));
    expect(sound()).toBe('running');
  });

  it('sleeps while a phone shows something else, and comes back with the page', async () => {
    await begin(true);
    showPage(false);
    expect(sound()).toBe('suspended');
    showPage(true);
    expect(sound()).toBe('running');
  });

  it('goes on behind another window on a computer', async () => {
    await begin(false);
    showPage(false);
    expect(sound()).toBe('running');
  });
});
