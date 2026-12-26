import { create } from 'zustand';
import { hasTouch } from '../input/touch.ts';
import { Daytime } from './daytime.ts';

export const Quality = { High: 'high', Low: 'low' } as const;
export type Quality = (typeof Quality)[keyof typeof Quality];

export const Sound = { On: 'on', Off: 'off' } as const;
export type Sound = (typeof Sound)[keyof typeof Sound];

const STORAGE_KEYS = {
  quality: 'deliveras.quality',
  daytime: 'deliveras.daytime',
  sound: 'deliveras.sound',
  voices: 'deliveras.voices',
} as const;

/** What this computer chose last time, if it is still one of the options. */
function storedChoice<T extends string>(key: string, options: Record<string, T>): T | undefined {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(key);
  } catch {
    // Storage can be blocked; the default is fine then.
  }
  return Object.values(options).find((option) => option === stored);
}

function store(key: string, choice: string): void {
  try {
    localStorage.setItem(key, choice);
  } catch {
    // Then it simply lasts until the page closes.
  }
}

/** Choices that belong to this computer, not to the shift. */
interface Settings {
  quality: Quality;
  daytime: Daytime;
  /** The game itself: engines, horns, crashes. */
  sound: Sound;
  /** The microphones of the other riders. */
  voices: Sound;
}

export const useSettings = create<Settings>()(() => ({
  quality: storedChoice(STORAGE_KEYS.quality, Quality) ?? (hasTouch ? Quality.Low : Quality.High),
  daytime: storedChoice(STORAGE_KEYS.daytime, Daytime) ?? Daytime.Changing,
  sound: storedChoice(STORAGE_KEYS.sound, Sound) ?? Sound.On,
  voices: storedChoice(STORAGE_KEYS.voices, Sound) ?? Sound.On,
}));

export function setQuality(quality: Quality): void {
  useSettings.setState({ quality });
  store(STORAGE_KEYS.quality, quality);
}

export function setDaytime(daytime: Daytime): void {
  useSettings.setState({ daytime });
  store(STORAGE_KEYS.daytime, daytime);
}

const opposite = (sound: Sound): Sound => (sound === Sound.On ? Sound.Off : Sound.On);

export function toggleSound(): void {
  const sound = opposite(useSettings.getState().sound);
  useSettings.setState({ sound });
  store(STORAGE_KEYS.sound, sound);
}

export function toggleVoices(): void {
  const voices = opposite(useSettings.getState().voices);
  useSettings.setState({ voices });
  store(STORAGE_KEYS.voices, voices);
}
