import { PROXIMITY_RADIUS } from '@deliveras/shared';
import { hasTouch } from '../input/touch.ts';
import { download } from '../net/download.ts';
import { countParts, LoadingStage } from '../state/loading.ts';
import { Sound, useSettings } from '../state/settings.ts';
import { claimAudioSession } from './audio-session.ts';
import type { EngineMix } from './engine.ts';

const FILES = { horn: 'scooter-horn.wav', engineIdle: 'engine-idle.wav', engineRun: 'engine-run.wav' } as const;
type Recording = keyof typeof FILES;
/** How loud the horn is from the saddle, and how much of its upper range is left near by and far away (Hz). */
const HORN = { volume: 0.26, dullest: 900, brightest: 10_000 } as const;

/** Engines glide to every new sound (seconds). */
const GLIDE = 0.05;

let context: AudioContext | null = null;
/** Everything goes through this one, so that one switch mutes the game. */
let master: GainNode | null = null;
const recordings: Partial<Record<Recording, AudioBuffer>> = {};

let preparation: Promise<void> | undefined;

/**
 * Opening the sound output makes the picture stop for a moment, so it happens behind the loading screen.
 * Never fails: the game can be played without sound.
 */
export function prepareAudio(): Promise<void> {
  preparation ??= countParts(LoadingStage.Sound, 1)(openAudio());
  return preparation;
}

async function openAudio(): Promise<void> {
  try {
    claimAudioSession();
    const audio = new AudioContext();
    const volume = (): number => (useSettings.getState().sound === Sound.Off ? 0 : 1);
    const output = new GainNode(audio, { gain: volume() });
    output.connect(audio.destination);
    useSettings.subscribe(() => output.gain.setTargetAtTime(volume(), audio.currentTime, GLIDE));
    context = audio;
    master = output;
    await Promise.all((Object.keys(FILES) as Recording[]).map((name) => loadRecording(audio, name)));
  } catch (error) {
    console.warn('The game stays silent:', error);
  }
}

/** One that is missing leaves the others alone. */
async function loadRecording(audio: AudioContext, name: Recording): Promise<void> {
  try {
    const file = await download(`${import.meta.env.BASE_URL}sounds/${FILES[name]}`);
    recordings[name] = await audio.decodeAudioData(await file.arrayBuffer());
  } catch (error) {
    console.warn('A sound is missing:', error);
  }
}

/** For listening to what comes in. The voices of the others are not played through it. */
export const getAudio = (): AudioContext | null => context;

/** Does nothing while the sound is on. Fails during a phone call, and then the next touch tries again. */
function wakeAudio(): void {
  if (context && context.state !== 'running') context.resume().catch(() => undefined);
}

/** A phone in the pocket must not hum on. On a computer riders do listen while they look at another window. */
function followPage(): void {
  if (!document.hidden) wakeAudio();
  else if (hasTouch) context?.suspend().catch(() => undefined);
}

/**
 * Browsers only allow sound after a user gesture: call this from the start button. A phone puts the sound to
 * sleep again when somebody calls or the screen locks, so from then on every touch wakes it up.
 */
export function unlockAudio(): void {
  wakeAudio();
  // Adding the same listener twice has no effect.
  window.addEventListener('pointerup', wakeAudio);
  window.addEventListener('keydown', wakeAudio);
  document.addEventListener('visibilitychange', followPage);
}

/** A recording that starts over at its end. */
interface Loop {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

interface Tone {
  type: OscillatorType;
  frequency: number;
  endFrequency?: number;
  start: number;
  duration: number;
  volume: number;
}

function playTones(tones: readonly Tone[], cutoff = 4_000): void {
  if (!context || !master || context.state !== 'running') return;
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: cutoff });
  filter.connect(master);
  let last: OscillatorNode | undefined;
  for (const { type, frequency, endFrequency, start, duration, volume } of tones) {
    const from = context.currentTime + start;
    const oscillator = new OscillatorNode(context, { type, frequency });
    const gain = new GainNode(context, { gain: 0 });
    gain.gain.setValueAtTime(0, from);
    gain.gain.linearRampToValueAtTime(volume, from + 0.015);
    gain.gain.setValueAtTime(volume, from + duration * 0.7);
    gain.gain.linearRampToValueAtTime(0, from + duration);
    if (endFrequency) oscillator.frequency.linearRampToValueAtTime(endFrequency, from + duration);
    oscillator.connect(gain).connect(filter);
    oscillator.start(from);
    oscillator.stop(from + duration);
    last = oscillator;
  }
  if (last) last.onended = () => filter.disconnect();
}

/** A recording of a real motorbike horn, fading out with distance (metres). */
export function playHorn(distance: number): void {
  const nearness = 1 - distance / PROXIMITY_RADIUS;
  const { horn } = recordings;
  if (nearness <= 0 || !context || !master || !horn || context.state !== 'running') return;
  const source = new AudioBufferSourceNode(context, { buffer: horn });
  // Distance also dulls the sound.
  const frequency = HORN.dullest + (HORN.brightest - HORN.dullest) * nearness ** 2;
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency });
  const gain = new GainNode(context, { gain: HORN.volume * nearness ** 1.5 });
  source.connect(filter).connect(gain).connect(master);
  source.onended = () => gain.disconnect();
  source.start();
}

/** One engine that runs until it is stopped. */
export interface EngineVoice {
  /** `nearness` goes from 0 (out of earshot) to 1 (in the saddle). */
  play: (mix: EngineMix, nearness: number) => void;
  stop: () => void;
}

/** Null as long as there is nothing to play it with. */
export function startEngine(): EngineVoice | null {
  const { engineIdle, engineRun } = recordings;
  if (!context || !master || !engineIdle || !engineRun) return null;
  const audio = context;
  const filter = new BiquadFilterNode(audio, { type: 'lowpass', frequency: HORN.dullest });
  const output = new GainNode(audio, { gain: 0 });
  filter.connect(output).connect(master);
  const [idle, run] = [engineIdle, engineRun].map((buffer) => {
    const source = new AudioBufferSourceNode(audio, { buffer, loop: true });
    const gain = new GainNode(audio, { gain: 0 });
    source.connect(gain).connect(filter);
    // Somewhere in the recording: engines that start together must not bang in step.
    source.start(0, Math.random() * buffer.duration);
    return { source, gain };
  }) as [Loop, Loop];

  const glide = (param: AudioParam, value: number): void => {
    param.setTargetAtTime(value, audio.currentTime, GLIDE);
  };
  return {
    play: (mix, nearness) => {
      for (const [loop, { rate, volume }] of [
        [idle, mix.idle],
        [run, mix.run],
      ] as const) {
        glide(loop.source.playbackRate, rate);
        glide(loop.gain.gain, volume);
      }
      glide(filter.frequency, HORN.dullest + (mix.cutoff - HORN.dullest) * nearness);
      glide(output.gain, nearness ** 2);
    },
    stop: () => {
      glide(output.gain, 0);
      const end = audio.currentTime + GLIDE * 6;
      for (const { source } of [idle, run]) source.stop(end);
      idle.source.onended = () => output.disconnect();
    },
  };
}

export function playCrash(impact: number): void {
  const volume = Math.min(0.35, 0.05 + impact * 0.02);
  playTones(
    [
      { type: 'triangle', frequency: 130, endFrequency: 40, start: 0, duration: 0.22, volume },
      { type: 'square', frequency: 90, endFrequency: 30, start: 0.02, duration: 0.14, volume: volume * 0.4 },
    ],
    900,
  );
}

export function playOfferPing(): void {
  playTones([
    { type: 'sine', frequency: 880, start: 0, duration: 0.14, volume: 0.12 },
    { type: 'sine', frequency: 1_175, start: 0.16, duration: 0.22, volume: 0.12 },
  ]);
}

export function playSuccess(): void {
  playTones([
    { type: 'triangle', frequency: 523, start: 0, duration: 0.12, volume: 0.14 },
    { type: 'triangle', frequency: 659, start: 0.11, duration: 0.12, volume: 0.14 },
    { type: 'triangle', frequency: 784, start: 0.22, duration: 0.26, volume: 0.14 },
  ]);
}
