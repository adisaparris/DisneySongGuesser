import { describe, expect, it } from 'vitest';
import { LADDER, PREVIEW_LENGTH_S } from '../config';
import { MAX_FADE_S, clipWindow, fadeTime, gainEnvelope, randomOffset } from './clipMath';

describe('clipWindow', () => {
  it('passes through a clip that already fits', () => {
    expect(clipWindow(3, 2, 30)).toEqual({ offset: 3, duration: 2 });
  });

  it('pulls the start back so a long chapter fits inside the preview', () => {
    expect(clipWindow(25, 15, 30)).toEqual({ offset: 15, duration: 15 });
  });

  it('clamps negative offsets to zero', () => {
    expect(clipWindow(-1, 0.1, 30)).toEqual({ offset: 0, duration: 0.1 });
  });

  it('shortens a clip longer than a truncated preview', () => {
    expect(clipWindow(5, 15, 10)).toEqual({ offset: 0, duration: 10 });
  });

  it('fits every ladder step at any offset inside a full preview', () => {
    for (const step of LADDER) {
      for (const offset of [0, 10, 20, 29.9]) {
        const w = clipWindow(offset, step, PREVIEW_LENGTH_S);
        expect(w.duration).toBe(step);
        expect(w.offset + w.duration).toBeLessThanOrEqual(PREVIEW_LENGTH_S);
      }
    }
  });
});

describe('fadeTime', () => {
  it('caps the fade for long clips', () => {
    expect(fadeTime(15)).toBe(MAX_FADE_S);
  });

  it('never takes more than a quarter of a very short clip', () => {
    expect(fadeTime(0.02)).toBeCloseTo(0.005);
  });
});

describe('randomOffset', () => {
  it('spans from zero up to the latest start that still fits', () => {
    expect(randomOffset(15, 30, () => 0)).toBe(0);
    expect(randomOffset(15, 30, () => 0.999999)).toBeLessThan(15);
    expect(randomOffset(40, 30, () => 0.5)).toBe(0);
  });
});

describe('gainEnvelope', () => {
  it('starts silent and ends silent exactly at t0 + duration', () => {
    const points = gainEnvelope(10, 0.1, 0.8);
    expect(points[0]).toEqual({ time: 10, value: 0, ramp: false });
    expect(points.at(-1)).toEqual({ time: 10.1, value: 0, ramp: true });
  });

  it('holds the requested volume between the fades', () => {
    const points = gainEnvelope(0, 2, 0.5);
    expect(points[1]).toMatchObject({ time: MAX_FADE_S, value: 0.5 });
    expect(points[2]).toMatchObject({ time: 2 - MAX_FADE_S, value: 0.5 });
  });

  it('keeps automation times in order for the shortest chapter', () => {
    const times = gainEnvelope(0, LADDER[0], 1).map((p) => p.time);
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});
