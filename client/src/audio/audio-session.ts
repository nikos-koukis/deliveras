import { Mic, useVoice } from '../state/voice.ts';

/** Only Safari has it, since iOS 17, and TypeScript does not know it yet. */
interface AudioSession {
  type: 'auto' | 'playback' | 'play-and-record';
}

declare global {
  interface Navigator {
    readonly audioSession?: AudioSession;
  }
}

/**
 * Tells an iPhone that sound belongs to the game. Otherwise it plays none in silent mode, until the
 * microphone opens. While that is open the game has to say so, or the iPhone refuses to open it.
 */
export function claimAudioSession(): void {
  const { audioSession } = navigator;
  if (!audioSession) return;
  const follow = (mic: Mic): void => {
    audioSession.type = mic === Mic.Closed ? 'playback' : 'play-and-record';
  };
  follow(useVoice.getState().mic);
  useVoice.subscribe(({ mic }, before) => {
    if (mic !== before.mic) follow(mic);
  });
}
