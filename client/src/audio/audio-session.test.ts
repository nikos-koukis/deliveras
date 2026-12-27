import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Mic, MicProblem, SILENCE, useVoice } from '../state/voice.ts';
import { claimAudioSession } from './audio-session.ts';

describe('what an iPhone is told about the sound', () => {
  beforeEach(() => useVoice.setState(SILENCE));
  afterEach(() => vi.unstubAllGlobals());

  const claim = (): { type: string } => {
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    claimAudioSession();
    return audioSession;
  };

  it('plays in silent mode, without a microphone', () => {
    expect(claim().type).toBe('playback');
  });

  it('allows the microphone before it opens, and until it closes', () => {
    const session = claim();
    // The voice chat says this first and asks for the microphone after it.
    useVoice.setState({ mic: Mic.Opening });
    expect(session.type).toBe('play-and-record');
    useVoice.setState({ mic: Mic.Open });
    expect(session.type).toBe('play-and-record');
    useVoice.setState({ mic: Mic.Closed });
    expect(session.type).toBe('playback');
  });

  it('goes back when the microphone does not open', () => {
    const session = claim();
    useVoice.setState({ mic: Mic.Opening });
    useVoice.setState({ mic: Mic.Closed, problem: MicProblem.Denied });
    expect(session.type).toBe('playback');
  });

  it('leaves the session alone while others speak', () => {
    const session = claim();
    session.type = 'untouched';
    useVoice.setState({ speaking: ['a'] });
    expect(session.type).toBe('untouched');
  });

  it('does nothing in the other browsers', () => {
    vi.stubGlobal('navigator', {});
    expect(claimAudioSession).not.toThrow();
  });
});
