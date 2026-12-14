/**
 * Spike engine A (preferred): fetch → decodeAudioData → AudioBufferSourceNode.
 *
 * `source.start(when, offset, duration)` plays exactly `duration` seconds of
 * the buffer, so a 0.1 s chapter really lasts 0.1 s (to the sample). This only
 * works because Apple's preview CDN answers with `Access-Control-Allow-Origin: *`;
 * without CORS the fetch rejects and the page falls back to engine B.
 */
import { clipWindow, fadeTime, gainEnvelope } from '../audio/clipMath';

/** Small scheduling lead so the fade-in automation lands before the first sample. */
const LOOKAHEAD_S = 0.02;

export type LoadReport = {
  status: number;
  bytes: number;
  contentType: string | null;
  fetchMs: number;
  decodeMs: number;
  durationS: number;
  sampleRate: number;
  channels: number;
};

export type WebAudioPlayReport = {
  offset: number;
  /** Scheduled clip length: what the listener hears, to the sample. */
  duration: number;
  samples: number;
  /** Context time from scheduled start to `ended`; render-quantum granularity. */
  observedS: number;
  stoppedEarly: boolean;
};

export type ContextInfo = {
  state: string;
  sampleRate: number;
  baseLatency: number | null;
  outputLatency: number | null;
  audioSession: string | null;
};

/** Safari 16.4+: lets Web Audio play while the iPhone's ring/silent switch is on silent. */
type AudioSessionNavigator = Navigator & { audioSession?: { type: string } };

type Current = {
  source: AudioBufferSourceNode;
  gain: GainNode;
  t0: number;
  duration: number;
  stoppedEarly: boolean;
};

export class WebAudioClipEngine {
  private readonly url: string;
  private ctx: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private loading: Promise<LoadReport> | null = null;
  private current: Current | null = null;

  constructor(url: string) {
    this.url = url;
  }

  /**
   * Created lazily. It may be created before any tap (it starts suspended, which
   * is fine for decoding); play() resumes it inside the tap, which iOS requires.
   */
  private get context(): AudioContext {
    if (!this.ctx) {
      const nav = navigator as AudioSessionNavigator;
      if (nav.audioSession) nav.audioSession.type = 'playback';
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
    }
    return this.ctx;
  }

  /** Fetches and decodes once; later calls share the same promise. Retries after a failure. */
  load(): Promise<LoadReport> {
    this.loading ??= this.fetchAndDecode().catch((err: unknown) => {
      this.loading = null;
      throw err;
    });
    return this.loading;
  }

  private async fetchAndDecode(): Promise<LoadReport> {
    const t0 = performance.now();
    // A missing CORS header surfaces here as a TypeError ("Failed to fetch" /
    // "Load failed"), not as an HTTP status.
    const res = await fetch(this.url, { mode: 'cors', credentials: 'omit' });
    if (!res.ok) throw new Error(`HTTP ${res.status} from the preview CDN`);
    const data = await res.arrayBuffer();
    // Read the size now: decodeAudioData detaches the ArrayBuffer (byteLength → 0).
    const bytes = data.byteLength;
    const t1 = performance.now();
    const buffer = await this.context.decodeAudioData(data);
    const t2 = performance.now();
    this.buffer = buffer;
    return {
      status: res.status,
      bytes,
      contentType: res.headers.get('content-type'),
      fetchMs: t1 - t0,
      decodeMs: t2 - t1,
      durationS: buffer.duration,
      sampleRate: buffer.sampleRate,
      channels: buffer.numberOfChannels,
    };
  }

  /**
   * Plays one clip. Call it synchronously from the tap/click handler: the
   * resume() below must run inside the user gesture on iOS.
   */
  async play(
    offset: number,
    duration: number,
    volume: number,
    onEnded?: (report: WebAudioPlayReport) => void,
  ): Promise<void> {
    const ctx = this.context;
    const resumed = ctx.state === 'running' ? Promise.resolve() : ctx.resume();
    await this.load();
    await resumed;
    const buffer = this.buffer!;

    this.stop();

    const win = clipWindow(offset, duration, buffer.duration);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    source.connect(gain).connect(ctx.destination);

    const t0 = ctx.currentTime + LOOKAHEAD_S;
    for (const p of gainEnvelope(t0, win.duration, volume)) {
      if (p.ramp) gain.gain.linearRampToValueAtTime(p.value, p.time);
      else gain.gain.setValueAtTime(p.value, p.time);
    }
    source.start(t0, win.offset, win.duration);

    const current: Current = { source, gain, t0, duration: win.duration, stoppedEarly: false };
    this.current = current;
    source.onended = () => {
      gain.disconnect();
      if (this.current === current) this.current = null;
      onEnded?.({
        offset: win.offset,
        duration: win.duration,
        samples: Math.round(win.duration * ctx.sampleRate),
        observedS: ctx.currentTime - t0,
        stoppedEarly: current.stoppedEarly,
      });
    };
  }

  /** Stops the current clip with a short fade so it doesn't click. */
  stop(): void {
    const cur = this.current;
    if (!cur || !this.ctx) return;
    this.current = null;
    cur.stoppedEarly = true;
    const now = this.ctx.currentTime;
    const fade = fadeTime(cur.duration);
    cur.gain.gain.cancelScheduledValues(now);
    cur.gain.gain.setValueAtTime(cur.gain.gain.value, now);
    cur.gain.gain.linearRampToValueAtTime(0, now + fade);
    cur.source.stop(now + fade);
  }

  /** 0–1 through the current clip, or null when nothing is playing. */
  progress(): number | null {
    const cur = this.current;
    if (!cur || !this.ctx) return null;
    const p = (this.ctx.currentTime - cur.t0) / cur.duration;
    return Math.min(1, Math.max(0, p));
  }

  info(): ContextInfo | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const nav = navigator as AudioSessionNavigator;
    return {
      state: ctx.state,
      sampleRate: ctx.sampleRate,
      baseLatency: ctx.baseLatency ?? null,
      outputLatency: ctx.outputLatency ?? null,
      audioSession: nav.audioSession?.type ?? null,
    };
  }
}
