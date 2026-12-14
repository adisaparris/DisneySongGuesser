/**
 * Plays exact slices of Apple's 30-second previews with Web Audio.
 *
 * The Phase 0 spike (src/spike/FINDINGS.md) showed that Apple's preview CDN
 * sends `Access-Control-Allow-Origin: *`, so we can fetch a preview, decode it,
 * and play it with `AudioBufferSourceNode.start(when, offset, duration)`. That
 * timing is exact to the sample: a 0.1 s chapter really lasts 0.1 s. Audio is
 * streamed from Apple at runtime and only ever held in memory.
 *
 * iOS rules: the AudioContext must be resumed inside a user gesture, so call
 * play() (or unlock()) synchronously from the tap or key handler. Setting
 * `navigator.audioSession.type = 'playback'` (Safari 16.4+) lets clips play
 * even when the phone's silent switch is on.
 */
import { clipWindow, fadeTime, gainEnvelope } from './clipMath';

/** Small scheduling lead so the fade-in lands before the first sample. */
const LOOKAHEAD_S = 0.02;
/** Decoded previews kept in memory: this round, the next one, and one spare. */
const CACHE_SIZE = 3;

type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

export type ClipPlayerDeps = {
  createContext: () => AudioContext;
  fetch: typeof fetch;
};

type Current = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  /** Context time the clip starts at. */
  t0: number;
  duration: number;
  stopped: boolean;
};

export type Playback = {
  /** Seconds heard so far (0 until the scheduled start). */
  elapsed: number;
  duration: number;
};

function browserDeps(): ClipPlayerDeps {
  return {
    createContext: () => {
      const nav = navigator as AudioSessionNavigator;
      if (nav.audioSession) nav.audioSession.type = 'playback';
      return new AudioContext({ latencyHint: 'interactive' });
    },
    fetch: (...args) => fetch(...args),
  };
}

export class ClipPlayer {
  private readonly deps: ClipPlayerDeps;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private volume = 1;
  /** In-flight and finished loads by URL, oldest first (a small LRU). */
  private readonly loads = new Map<string, Promise<AudioBuffer>>();
  private readonly decoded = new Map<string, AudioBuffer>();
  private current: Current | null = null;

  constructor(deps: ClipPlayerDeps = browserDeps()) {
    this.deps = deps;
  }

  /**
   * Created lazily. It may be created before any tap: it starts suspended,
   * which is fine for decoding.
   */
  private get context(): AudioContext {
    if (!this.ctx) {
      this.ctx = this.deps.createContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** Call synchronously inside a tap, click or key press: iOS only starts audio there. */
  unlock(): void {
    const ctx = this.context;
    if (ctx.state !== 'running') void ctx.resume();
  }

  /** Fetches and decodes a preview once; later calls share the result. A failure can be retried. */
  load(url: string): Promise<AudioBuffer> {
    const existing = this.loads.get(url);
    if (existing) {
      // Refresh its place in the LRU.
      this.loads.delete(url);
      this.loads.set(url, existing);
      return existing;
    }
    const loading = this.fetchAndDecode(url).then(
      (buffer) => {
        if (this.loads.get(url) === loading) this.decoded.set(url, buffer);
        return buffer;
      },
      (err: unknown) => {
        if (this.loads.get(url) === loading) this.loads.delete(url);
        throw err;
      },
    );
    this.loads.set(url, loading);
    this.evict();
    return loading;
  }

  /** Starts loading in the background; errors surface on the next load() or isReady(). */
  preload(url: string): void {
    this.load(url).catch(() => {});
  }

  /** True once the preview is decoded, so play() can start it straight away. */
  isReady(url: string): boolean {
    return this.decoded.has(url);
  }

  private evict(): void {
    while (this.loads.size > CACHE_SIZE) {
      const oldest = this.loads.keys().next().value as string;
      this.loads.delete(oldest);
      this.decoded.delete(oldest);
    }
  }

  private async fetchAndDecode(url: string): Promise<AudioBuffer> {
    const res = await this.deps.fetch(url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ${url}`);
    const data = await res.arrayBuffer();
    return this.context.decodeAudioData(data);
  }

  /**
   * Plays `duration` seconds of a decoded preview from `offset`, clamped to fit
   * the preview. Stops whatever was playing. Returns false (and plays nothing)
   * if the preview isn't decoded yet. `onEnded` runs only when the clip plays
   * to its end, not when stop() or another play() cuts it short.
   */
  play(url: string, offset: number, duration: number, onEnded?: () => void): boolean {
    const buffer = this.decoded.get(url);
    if (!buffer) return false;
    const ctx = this.context;
    this.unlock();
    this.stop();

    const win = clipWindow(offset, duration, buffer.duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    source.connect(gain).connect(this.master!);

    const t0 = ctx.currentTime + LOOKAHEAD_S;
    for (const p of gainEnvelope(t0, win.duration, 1)) {
      if (p.ramp) gain.gain.linearRampToValueAtTime(p.value, p.time);
      else gain.gain.setValueAtTime(p.value, p.time);
    }
    source.start(t0, win.offset, win.duration);

    const current: Current = { source, gain, t0, duration: win.duration, stopped: false };
    this.current = current;
    source.onended = () => {
      gain.disconnect();
      if (this.current === current) this.current = null;
      if (!current.stopped) onEnded?.();
    };
    return true;
  }

  /** Stops the current clip with a short fade so it doesn't click. */
  stop(): void {
    const cur = this.current;
    if (!cur || !this.ctx) return;
    this.current = null;
    cur.stopped = true;
    const now = this.ctx.currentTime;
    const fade = fadeTime(cur.duration);
    cur.gain.gain.cancelScheduledValues(now);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
    cur.gain.gain.linearRampToValueAtTime(0, now + fade);
    cur.source.stop(now + fade);
  }

  /** How far through the current clip we are, or null when nothing is playing. */
  playback(): Playback | null {
    const cur = this.current;
    if (!cur || !this.ctx) return null;
    const elapsed = Math.min(cur.duration, Math.max(0, this.ctx.currentTime - cur.t0));
    return { elapsed, duration: cur.duration };
  }

  /** 0 to 1. Applies to the clip that's playing as well as later ones. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
    if (this.master && this.ctx) this.master.gain.setValueAtTime(this.volume, this.ctx.currentTime);
  }
}

/** The app's one player. Creating it touches no browser APIs until it's used. */
export const clipPlayer = new ClipPlayer();
