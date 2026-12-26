import { create } from 'zustand';

export const Mic = { Closed: 'closed', Opening: 'opening', Open: 'open' } as const;
export type Mic = (typeof Mic)[keyof typeof Mic];

/** Why the microphone did not open. */
export const MicProblem = {
  /** The browser or the rider said no. */
  Denied: 'denied',
  /** There is none, or something else is using it. */
  Missing: 'missing',
  /** The server has no relay for the voices. */
  NoVoice: 'noVoice',
} as const;
export type MicProblem = (typeof MicProblem)[keyof typeof MicProblem];

export interface VoiceState {
  mic: Mic;
  problem: MicProblem | null;
  /** True while our own open microphone picks up a voice. */
  isSpeaking: boolean;
  /** Ids of the other riders who are speaking right now. */
  speaking: readonly string[];
}

export const SILENCE: VoiceState = { mic: Mic.Closed, problem: null, isSpeaking: false, speaking: [] };

export const useVoice = create<VoiceState>()(() => SILENCE);
