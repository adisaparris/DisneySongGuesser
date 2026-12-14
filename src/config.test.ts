import { describe, expect, it } from 'vitest';
import { APP_NAME, CHAPTER_NUMERALS, LADDER, PREVIEW_LENGTH_S } from './config';

describe('config', () => {
  it('keeps "Disney" out of the app name', () => {
    expect(APP_NAME.toLowerCase()).not.toContain('disney');
  });

  it('has a strictly increasing ladder that fits inside a preview', () => {
    for (let i = 1; i < LADDER.length; i++) {
      expect(LADDER[i]).toBeGreaterThan(LADDER[i - 1]);
    }
    expect(LADDER[0]).toBeGreaterThan(0);
    expect(LADDER[LADDER.length - 1]).toBeLessThanOrEqual(PREVIEW_LENGTH_S);
  });

  it('labels every chapter', () => {
    expect(CHAPTER_NUMERALS).toHaveLength(LADDER.length);
  });
});
