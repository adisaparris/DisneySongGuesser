import { describe, expect, it } from 'vitest';
import { CHAPTER_NUMERALS, FOOTER_DISCLAIMER, LADDER, PREVIEW_LENGTH_S } from './config';

describe('config', () => {
  it('keeps the disclaimer, since the name says "Disney"', () => {
    expect(FOOTER_DISCLAIMER).toContain(
      'Fan-made game. Not affiliated with or endorsed by Disney.',
    );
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
