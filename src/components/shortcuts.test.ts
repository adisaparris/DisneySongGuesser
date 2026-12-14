import { describe, expect, it } from 'vitest';
import { shortcutFor } from './shortcuts';

const key = (k: string, extra: Partial<Parameters<typeof shortcutFor>[0]> = {}) =>
  shortcutFor({ key: k, modified: false, repeat: false, inControl: false, ...extra });

describe('shortcutFor', () => {
  it('maps Space to play, S to skip and Enter to next', () => {
    expect(key(' ')).toBe('play');
    expect(key('s')).toBe('skip');
    expect(key('S')).toBe('skip');
    expect(key('Enter')).toBe('next');
    expect(key('x')).toBeNull();
  });

  it('stays out of the way while typing or with a control focused', () => {
    expect(key(' ', { inControl: true })).toBeNull();
    expect(key('s', { inControl: true })).toBeNull();
  });

  it('ignores modified and auto-repeated keys', () => {
    expect(key('s', { modified: true })).toBeNull();
    expect(key(' ', { repeat: true })).toBeNull();
  });
});
