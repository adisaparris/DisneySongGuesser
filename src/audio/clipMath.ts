/**
 * Pure timing helpers for clip playback. No DOM or Web Audio here, so they are
 * unit-tested and shared by the spike engines and (from Phase 2) ClipPlayer.
 */

/** Longest fade applied at each end of a clip, in seconds. Avoids clicks. */
export const MAX_FADE_S = 0.008;

/**
 * Where a clip starts and how long it lasts inside a decoded preview.
 * Clamps so the whole clip fits: a 15 s chapter with a 25 s start offset in a
 * 30 s preview starts at 15 s instead of running off the end.
 */
export function clipWindow(
  offset: number,
  duration: number,
  bufferDuration: number,
): { offset: number; duration: number } {
  const d = Math.max(0, Math.min(duration, bufferDuration));
  const latestStart = Math.max(0, bufferDuration - d);
  const o = Math.min(Math.max(0, offset), latestStart);
  return { offset: o, duration: d };
}

/** Fade length for a clip: at most MAX_FADE_S, and never more than a quarter of the clip. */
export function fadeTime(duration: number, maxFade = MAX_FADE_S): number {
  return Math.max(0, Math.min(maxFade, duration / 4));
}

/** A random start offset that still leaves room for a clip of `duration` (Expert mode). */
export function randomOffset(
  duration: number,
  bufferDuration: number,
  random: () => number = Math.random,
): number {
  return random() * Math.max(0, bufferDuration - duration);
}

export type EnvelopePoint = {
  /** Context time in seconds. */
  time: number;
  value: number;
  /** true: linear ramp to this point; false: jump to this value at this time. */
  ramp: boolean;
};

/**
 * Gain automation for one clip starting at context time `t0`: silent, fade in,
 * hold at `volume`, fade out, ending exactly at `t0 + duration`.
 */
export function gainEnvelope(t0: number, duration: number, volume: number): EnvelopePoint[] {
  const fade = fadeTime(duration);
  return [
    { time: t0, value: 0, ramp: false },
    { time: t0 + fade, value: volume, ramp: true },
    { time: t0 + duration - fade, value: volume, ramp: false },
    { time: t0 + duration, value: 0, ramp: true },
  ];
}
