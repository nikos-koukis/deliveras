import { MAX_VOICES, VoiceSignalKind, type VoiceAccess, type VoiceSignal } from '@deliveras/shared';
import { getAudio, unlockAudio } from '../audio/sounds.ts';
import { hasTouch } from '../input/touch.ts';
import { live } from '../state/live.ts';
import { Sound, useSettings } from '../state/settings.ts';
import { Mic, MicProblem, SILENCE, useVoice } from '../state/voice.ts';
import { nearestRiders } from './nearest.ts';
import { describeSelf, measure, openPeer, type Meter } from './peer.ts';

const REFRESH_MS = 2_000;
const METER_MS = 100;
/** A connection that has not worked for this long is thrown away, and the speaker calls again. */
const GIVE_UP_MS = 12_000;
const ACCESS_LIMIT_MS = 8_000;
/** Clear speech, and light enough to send to eight riders over mobile data (bits per second). */
const BITRATE = 24_000;

/** What the voice chat needs from the connection to the server. */
export interface VoiceWire {
  /** Every rider is offered access when they join. This asks for it once more. */
  askAccess: () => void;
  signal: (signal: VoiceSignal) => void;
}

interface Link {
  peer: RTCPeerConnection;
  /** When it last worked, or else when it was opened. */
  workedAt: number;
}

/** Someone we send our voice to. */
interface Listener extends Link {
  sender: RTCRtpSender;
}

/** Someone whose voice we receive. */
interface Speaker extends Link {
  /** The speech has to come out of an ordinary player: Chrome cancels the echo of nothing else. */
  player: HTMLAudioElement;
  meter: Meter | null;
}

interface OpenMic {
  stream: MediaStream;
  meter: Meter | null;
}

/**
 * The live voices of one shift. Every open microphone calls the riders around it, each over a connection of its
 * own that carries sound one way only. So nobody has to agree on who calls whom, and listening needs no microphone.
 */
export class VoiceChat {
  private readonly listeners = new Map<string, Listener>();
  private readonly speakers = new Map<string, Speaker>();
  private readonly wire: VoiceWire;
  private readonly leaving = new AbortController();
  private access: Promise<VoiceAccess | null>;
  private grantAccess: (access: VoiceAccess | null) => void = () => undefined;
  /** A server from before the voice chat throws out riders who mention it, so nothing is sent until it offers. */
  private isOffered = false;
  private mic: OpenMic | null = null;
  /** Counts taps, so that a microphone that opens after the rider changed their mind is closed again. */
  private taps = 0;

  constructor(wire: VoiceWire) {
    this.wire = wire;
    this.access = this.awaitAccess();
    const timers = [setInterval(() => this.refresh(), REFRESH_MS), setInterval(() => this.watchLevels(), METER_MS)];
    const forgetSetting = useSettings.subscribe(() => this.applySetting());
    const { signal } = this.leaving;
    // An iPhone only starts a player during a touch. The next one is never far away in this game.
    window.addEventListener('pointerup', () => this.startPlayers(), { signal });
    document.addEventListener(
      'visibilitychange',
      () => {
        // The phone went into the pocket. On a computer riders do talk while they look at another window.
        if (document.hidden && hasTouch) this.closeMic();
      },
      { signal },
    );
    signal.addEventListener('abort', () => {
      timers.forEach(clearInterval);
      forgetSetting();
    });
  }

  /** The end of the shift: lets go of the microphone and of everyone else. */
  leave(): void {
    this.leaving.abort();
    this.closeMic();
    for (const id of this.listeners.keys()) this.hangUp(id);
    for (const id of this.speakers.keys()) this.dropSpeaker(id);
    useVoice.setState(SILENCE);
  }

  async toggleMic(): Promise<void> {
    if (useVoice.getState().mic !== Mic.Closed) {
      this.closeMic();
      return;
    }
    // A phone may have put the sound to sleep. Has to happen during the tap itself.
    unlockAudio();
    useVoice.setState({ mic: Mic.Opening, problem: null });
    const tap = (this.taps += 1);
    const opened = (await this.getAccess()) ? await openMicrophone() : MicProblem.NoVoice;
    const isWanted = tap === this.taps;
    if (typeof opened === 'string') {
      if (isWanted) useVoice.setState({ mic: Mic.Closed, problem: opened });
      return;
    }
    if (!isWanted) {
      stopTracks(opened);
      return;
    }
    const [track] = opened.getAudioTracks();
    // Unplugged, or taken away by the browser.
    track!.addEventListener('ended', () => this.closeMic());
    this.mic = { stream: opened, meter: measure(getAudio(), opened) };
    this.speakInto(track!);
    useVoice.setState({ mic: Mic.Open });
    this.refresh();
  }

  private closeMic(): void {
    this.taps += 1;
    if (this.mic) {
      stopTracks(this.mic.stream);
      this.mic.meter?.stop();
      this.mic = null;
      // The connections stay, so that the next word is heard at once.
      this.speakInto(null);
    }
    useVoice.setState({ mic: Mic.Closed, isSpeaking: false });
  }

  private speakInto(track: MediaStreamTrack | null): void {
    for (const { sender } of this.listeners.values()) sender.replaceTrack(track).catch(warn);
  }

  receiveAccess(access: VoiceAccess | null): void {
    this.isOffered = true;
    this.grantAccess(access);
  }

  receiveSignal({ riderId, kind, sdp }: VoiceSignal): void {
    if (kind === VoiceSignalKind.Offer) this.listenTo(riderId, sdp).catch(warn);
    else this.listeners.get(riderId)?.peer.setRemoteDescription({ type: 'answer', sdp }).catch(warn);
  }

  private awaitAccess(): Promise<VoiceAccess | null> {
    return new Promise((resolve) => {
      this.grantAccess = resolve;
      setTimeout(() => resolve(null), ACCESS_LIMIT_MS);
    });
  }

  /** Asks again after a no: the relay may only have had a bad moment. */
  private async getAccess(): Promise<VoiceAccess | null> {
    const asked = this.access;
    const access = await asked;
    if (!access && this.isOffered && this.access === asked) {
      this.access = this.awaitAccess();
      this.wire.askAccess();
    }
    return this.access;
  }

  /** Follows the riders as they come, go and move around. */
  private refresh(): void {
    const now = performance.now();
    const isLost = (id: string, link: Link): boolean => {
      if (link.peer.connectionState === 'connected') link.workedAt = now;
      return !live.others.has(id) || now - link.workedAt > GIVE_UP_MS;
    };
    for (const [id, speaker] of this.speakers) if (isLost(id, speaker)) this.dropSpeaker(id);
    for (const [id, listener] of this.listeners) if (isLost(id, listener)) this.hangUp(id);
    if (!this.mic) return;
    const wanted = nearestRiders(live.others, live.me, this.listeners);
    for (const id of this.listeners.keys()) if (!wanted.has(id)) this.hangUp(id);
    for (const id of wanted) if (!this.listeners.has(id)) this.call(id).catch(warn);
  }

  private async call(riderId: string): Promise<void> {
    const access = await this.getAccess();
    if (!access || !this.mic || this.listeners.has(riderId)) return;
    const peer = openPeer(access);
    const { sender } = peer.addTransceiver(this.mic.stream.getAudioTracks()[0]!, {
      direction: 'sendonly',
      sendEncodings: [{ maxBitrate: BITRATE }],
    });
    this.listeners.set(riderId, { peer, sender, workedAt: performance.now() });
    const sdp = await describeSelf(peer);
    if (this.listeners.get(riderId)?.peer === peer) this.wire.signal({ riderId, kind: VoiceSignalKind.Offer, sdp });
  }

  private hangUp(riderId: string): void {
    this.listeners.get(riderId)?.peer.close();
    this.listeners.delete(riderId);
  }

  private async listenTo(riderId: string, sdp: string): Promise<void> {
    const access = await this.getAccess();
    if (!access || this.leaving.signal.aborted) return;
    // They call again when the old connection broke.
    this.dropSpeaker(riderId);
    if (!this.makeRoomFor(riderId)) return;
    const peer = openPeer(access);
    const speaker: Speaker = { peer, player: new Audio(), meter: null, workedAt: performance.now() };
    this.speakers.set(riderId, speaker);
    peer.addEventListener('track', ({ track }) => {
      if (track.kind !== 'audio' || speaker.player.srcObject) return;
      const voice = new MediaStream([track]);
      speaker.player.srcObject = voice;
      speaker.meter = measure(getAudio(), voice);
      this.applySetting();
      this.startPlayers();
    });
    await peer.setRemoteDescription({ type: 'offer', sdp });
    const answer = await describeSelf(peer);
    if (this.speakers.get(riderId) === speaker) {
      this.wire.signal({ riderId, kind: VoiceSignalKind.Answer, sdp: answer });
    }
  }

  /** In a crowd the farthest speaker makes way for one who is closer. */
  private makeRoomFor(riderId: string): boolean {
    if (this.speakers.size < MAX_VOICES) return true;
    const distanceTo = (id: string): number => {
      const spot = live.others.get(id);
      return spot ? Math.hypot(spot.x - live.me.x, spot.z - live.me.z) : Infinity;
    };
    const farthest = [...this.speakers.keys()].reduce((a, b) => (distanceTo(b) > distanceTo(a) ? b : a));
    if (distanceTo(riderId) >= distanceTo(farthest)) return false;
    this.dropSpeaker(farthest);
    return true;
  }

  private dropSpeaker(riderId: string): void {
    const speaker = this.speakers.get(riderId);
    if (!speaker) return;
    speaker.peer.close();
    speaker.meter?.stop();
    speaker.player.srcObject = null;
    this.speakers.delete(riderId);
  }

  private startPlayers(): void {
    for (const { player } of this.speakers.values()) {
      if (player.srcObject && player.paused) player.play().catch(() => undefined);
    }
  }

  private applySetting(): void {
    const isMuted = useSettings.getState().voices === Sound.Off;
    for (const { player } of this.speakers.values()) player.muted = isMuted;
  }

  private watchLevels(): void {
    const before = useVoice.getState();
    const isSpeaking = this.mic?.meter?.isSpeaking() ?? false;
    const speaking = Array.from(this.speakers)
      .filter(([, { meter }]) => meter?.isSpeaking())
      .map(([id]) => id);
    if (isSpeaking !== before.isSpeaking) useVoice.setState({ isSpeaking });
    if (speaking.join() !== before.speaking.join()) useVoice.setState({ speaking });
  }
}

const warn = (error: unknown): void => console.warn('A voice connection failed:', error);

const stopTracks = (stream: MediaStream): void => stream.getTracks().forEach((track) => track.stop());

async function openMicrophone(): Promise<MediaStream | MicProblem> {
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
  } catch (error) {
    console.warn('The microphone did not open:', error);
    return error instanceof DOMException && error.name === 'NotAllowedError' ? MicProblem.Denied : MicProblem.Missing;
  }
}
