/**
 * Spike engine B (fallback): a plain <audio> element.
 *
 * Seek to the offset, play, and once `playing` fires stop it with a timer,
 * ramping the volume down first. This needs no CORS (no crossOrigin attribute,
 * the page never reads the bytes), but it is less precise: the timer and the
 * media pipeline add roughly 20–50 ms, which matters most for the 0.1 s chapter.
 *
 * iOS caveat: HTMLMediaElement.volume is read-only on iOS, so the fades below
 * do nothing there and clips can click at the edges.
 */
import { PREVIEW_LENGTH_S } from '../config';
import { clipWindow, fadeTime } from '../audio/clipMath';

export type MediaPlayReport = {
  offset: number;
  duration: number;
  /** Wall-clock time from `playing` to pause(). */
  wallS: number;
  /** How far the media clock actually advanced: closest to what was heard. */
  mediaS: number;
  /** Time from the tap to the `playing` event. */
  startLatencyMs: number;
  stoppedEarly: boolean;
};

type Session = {
  id: number;
  offset: number;
  duration: number;
  wall0: number | null;
  media0: number | null;
};

const FADE_STEP_MS = 2;

export class MediaElementClipEngine {
  private readonly audio: HTMLAudioElement;
  private session: Session | null = null;
  private nextId = 1;
  private timers: number[] = [];
  private onEnded: ((report: MediaPlayReport) => void) | undefined;
  private requestedAt = 0;

  constructor(url: string) {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.src = url;
  }

  /** Call synchronously from the tap/click handler: iOS only allows play() inside a gesture. */
  play(
    offset: number,
    duration: number,
    volume: number,
    onEnded?: (report: MediaPlayReport) => void,
  ): Promise<void> {
    this.stop();
    const a = this.audio;
    const total = Number.isFinite(a.duration) ? a.duration : PREVIEW_LENGTH_S;
    const win = clipWindow(offset, duration, total);
    const fade = fadeTime(win.duration);
    const session: Session = { id: this.nextId++, ...win, wall0: null, media0: null };
    this.session = session;
    this.onEnded = onEnded;
    this.requestedAt = performance.now();

    a.volume = 0;
    a.currentTime = win.offset;
    a.addEventListener(
      'playing',
      () => {
        if (this.session !== session) return;
        session.wall0 = performance.now();
        session.media0 = a.currentTime;
        this.ramp(0, volume, fade);
        this.timers.push(
          window.setTimeout(
            () => this.ramp(volume, 0, fade, () => this.finish(session, false)),
            Math.max(0, (win.duration - fade) * 1000),
          ),
        );
      },
      { once: true },
    );
    return a.play();
  }

  /** Stops the current clip early (fading out where the platform allows). */
  stop(): void {
    const session = this.session;
    if (!session) return;
    this.finish(session, true);
  }

  private finish(session: Session, stoppedEarly: boolean): void {
    if (this.session !== session) return;
    this.clearTimers();
    this.audio.pause();
    this.session = null;
    const now = performance.now();
    this.onEnded?.({
      offset: session.offset,
      duration: session.duration,
      wallS: session.wall0 === null ? 0 : (now - session.wall0) / 1000,
      mediaS: session.media0 === null ? 0 : this.audio.currentTime - session.media0,
      startLatencyMs: session.wall0 === null ? NaN : session.wall0 - this.requestedAt,
      stoppedEarly,
    });
  }

  private ramp(from: number, to: number, seconds: number, done?: () => void): void {
    const steps = Math.max(1, Math.round((seconds * 1000) / FADE_STEP_MS));
    let i = 0;
    const id = window.setInterval(() => {
      i++;
      this.audio.volume = from + ((to - from) * i) / steps;
      if (i >= steps) {
        window.clearInterval(id);
        done?.();
      }
    }, FADE_STEP_MS);
    this.timers.push(id);
  }

  private clearTimers(): void {
    // Timeout and interval ids share one pool, so clearTimeout clears either kind.
    for (const id of this.timers) window.clearTimeout(id);
    this.timers = [];
  }

  /** 0–1 through the current clip, or null when nothing is playing. */
  progress(): number | null {
    const s = this.session;
    if (!s) return null;
    if (s.media0 === null) return 0;
    const p = (this.audio.currentTime - s.offset) / s.duration;
    return Math.min(1, Math.max(0, p));
  }
}
