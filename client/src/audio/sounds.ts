import { PROXIMITY_RADIUS } from '@deliveras/shared';
import { countParts, LoadingStage } from '../state/loading.ts';

const HORN_FILE = `${import.meta.env.BASE_URL}sounds/scooter-horn.wav`;
/** How loud the horn is from the saddle, and how much of its upper range is left near by and far away (Hz). */
const HORN = { volume: 0.26, dullest: 900, brightest: 10_000 } as const;

let context: AudioContext | null = null;
let horn: AudioBuffer | null = null;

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
    context = new AudioContext();
    const response = await fetch(HORN_FILE);
    if (!response.ok) throw new Error(`${HORN_FILE}: ${response.status}`);
    horn = await context.decodeAudioData(await response.arrayBuffer());
  } catch (error) {
    console.warn('The horn stays silent:', error);
  }
}

/** Browsers only allow sound after a user gesture: call this from the start button. */
export function unlockAudio(): void {
  void context?.resume();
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
  if (!context || context.state !== 'running') return;
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency: cutoff });
  filter.connect(context.destination);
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
  if (nearness <= 0 || !context || !horn || context.state !== 'running') return;
  const source = new AudioBufferSourceNode(context, { buffer: horn });
  // Distance also dulls the sound.
  const frequency = HORN.dullest + (HORN.brightest - HORN.dullest) * nearness ** 2;
  const filter = new BiquadFilterNode(context, { type: 'lowpass', frequency });
  const gain = new GainNode(context, { gain: HORN.volume * nearness ** 1.5 });
  source.connect(filter).connect(gain).connect(context.destination);
  source.onended = () => gain.disconnect();
  source.start();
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
