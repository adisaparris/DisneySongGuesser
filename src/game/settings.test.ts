import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { filterPool, playablePool, poolCounts } from './pool';
import {
  DEFAULT_SETTINGS,
  DIFFICULTIES,
  randomStartOffset,
  roundRules,
  sanitizeSettings,
  wantsReducedMotion,
  type PoolFilters,
} from './settings';

const songs = JSON.parse(
  readFileSync(new URL('../../public/data/songs.json', import.meta.url), 'utf8'),
) as Song[];

const all: PoolFilters = { difficulty: 'hard', category: 'all', era: 'any' };
const pool = (f: Partial<PoolFilters>) => filterPool(songs, { ...all, ...f });

describe('pool filters', () => {
  it('Hard, Expert and Impossible play every song', () => {
    for (const difficulty of ['hard', 'expert', 'impossible'] as const) {
      expect(pool({ difficulty })).toHaveLength(songs.length);
    }
  });

  it('Easy plays only tier 1, Medium tiers 1 and 2', () => {
    const easy = pool({ difficulty: 'easy' });
    const medium = pool({ difficulty: 'medium' });
    expect(easy.length).toBeGreaterThan(0);
    expect(easy.every((s) => s.tier === 1)).toBe(true);
    expect(easy).toHaveLength(songs.filter((s) => s.tier === 1).length);
    expect(medium.every((s) => s.tier <= 2)).toBe(true);
    expect(medium).toHaveLength(songs.filter((s) => s.tier <= 2).length);
  });

  it('each category keeps only its own songs, and together they cover the pool', () => {
    const categories = ['animated', 'pixar', 'channel', 'live-stage'] as const;
    let total = 0;
    for (const category of categories) {
      const p = pool({ category });
      expect(p.length).toBeGreaterThan(0);
      expect(p.every((s) => s.category === category)).toBe(true);
      total += p.length;
    }
    expect(total).toBe(songs.length);
  });

  it('each era keeps only songs from its years, and together they cover the pool', () => {
    const ranges = {
      classic: [0, 1988],
      renaissance: [1989, 1999],
      '2000s': [2000, 2009],
      '2010s': [2010, 2019],
      '2020s': [2020, 9999],
    } as const;
    let total = 0;
    for (const [era, [from, to]] of Object.entries(ranges)) {
      const p = pool({ era: era as keyof typeof ranges });
      expect(p.length).toBeGreaterThan(0);
      expect(p.every((s) => s.year >= from && s.year <= to)).toBe(true);
      total += p.length;
    }
    expect(total).toBe(songs.length);
  });

  it('combines filters', () => {
    const p = pool({ difficulty: 'medium', category: 'animated', era: 'renaissance' });
    expect(p.length).toBeGreaterThan(0);
    expect(
      p.every((s) => s.tier <= 2 && s.category === 'animated' && s.year >= 1989 && s.year <= 1999),
    ).toBe(true);
    expect(p).toHaveLength(
      songs.filter(
        (s) => s.tier <= 2 && s.category === 'animated' && s.year >= 1989 && s.year <= 1999,
      ).length,
    );
  });

  it('falls back to every song when the filters match none', () => {
    const none = { difficulty: 'easy', category: 'pixar', era: 'classic' } as const;
    expect(filterPool(songs, none)).toHaveLength(0);
    const fallback = playablePool(songs, none);
    expect(fallback.fellBack).toBe(true);
    expect(fallback.ids).toHaveLength(songs.length);
    expect(playablePool(songs, all).fellBack).toBe(false);
  });
});

describe('pool counts', () => {
  it('counts the current pool and each option swapped in', () => {
    const filters: PoolFilters = { difficulty: 'medium', category: 'animated', era: 'any' };
    const counts = poolCounts(songs, filters);
    expect(counts.current).toBe(filterPool(songs, filters).length);
    expect(counts.category.animated).toBe(counts.current);
    expect(counts.category.pixar).toBe(filterPool(songs, { ...filters, category: 'pixar' }).length);
    expect(counts.difficulty.easy).toBe(
      filterPool(songs, { ...filters, difficulty: 'easy' }).length,
    );
    expect(counts.era.renaissance).toBe(
      filterPool(songs, { ...filters, era: 'renaissance' }).length,
    );
  });

  it('adds up: the parts of Everything and Any era sum to the whole', () => {
    const counts = poolCounts(songs, { difficulty: 'hard', category: 'all', era: 'any' });
    expect(counts.current).toBe(songs.length);
    const { all: everything, ...categories } = counts.category;
    const { any, ...eras } = counts.era;
    const sum = (r: Record<string, number>) => Object.values(r).reduce((a, b) => a + b, 0);
    expect(everything).toBe(songs.length);
    expect(any).toBe(songs.length);
    expect(sum(categories)).toBe(songs.length);
    expect(sum(eras)).toBe(songs.length);
  });

  it('never grows as the difficulty gets easier', () => {
    const counts = poolCounts(songs, { difficulty: 'hard', category: 'pixar', era: 'any' });
    expect(counts.difficulty.easy).toBeLessThanOrEqual(counts.difficulty.medium);
    expect(counts.difficulty.medium).toBeLessThanOrEqual(counts.difficulty.hard);
    expect(counts.difficulty.expert).toBe(counts.difficulty.hard);
    expect(counts.difficulty.impossible).toBe(counts.difficulty.hard);
  });

  it('shows which options would leave no songs', () => {
    const counts = poolCounts(songs, { difficulty: 'easy', category: 'pixar', era: 'any' });
    expect(counts.era.classic).toBe(0);
    expect(counts.current).toBeGreaterThan(0);
  });

  it('works on a made-up list', () => {
    const made = [
      { id: 'a', tier: 1, category: 'pixar', era: '2010s' },
      { id: 'b', tier: 2, category: 'pixar', era: '2000s' },
      { id: 'c', tier: 3, category: 'animated', era: 'classic' },
    ] as const;
    const counts = poolCounts(made, { difficulty: 'medium', category: 'pixar', era: 'any' });
    expect(counts.current).toBe(2);
    expect(counts.difficulty).toEqual({ easy: 1, medium: 2, hard: 2, expert: 2, impossible: 2 });
    expect(counts.category).toEqual({
      all: 2,
      animated: 0,
      pixar: 2,
      channel: 0,
      'live-stage': 0,
    });
    expect(counts.era).toEqual({
      any: 2,
      classic: 0,
      renaissance: 0,
      '2000s': 1,
      '2010s': 1,
      '2020s': 0,
    });
  });
});

describe('round rules', () => {
  it('starts on the chosen chapter and runs all five, except in Impossible', () => {
    expect(roundRules({ difficulty: 'medium', startChapter: 2 })).toEqual({
      firstChapter: 2,
      lastChapter: 4,
      randomStart: false,
    });
    expect(roundRules({ difficulty: 'impossible', startChapter: 0 })).toEqual({
      firstChapter: 0,
      lastChapter: 2,
      randomStart: true,
    });
  });

  it('turns an 8 s start into the last chapter in Impossible', () => {
    expect(roundRules({ difficulty: 'impossible', startChapter: 3 }).firstChapter).toBe(2);
  });

  it('uses a random start only in Expert and Impossible', () => {
    const random = DIFFICULTIES.filter(
      (d) => roundRules({ difficulty: d, startChapter: 0 }).randomStart,
    );
    expect(random).toEqual(['expert', 'impossible']);
  });

  it('keeps a random start clear of the end of the preview', () => {
    expect(randomStartOffset(4, () => 0)).toBe(0);
    expect(randomStartOffset(4, () => 0.9999)).toBeLessThanOrEqual(29 - 15);
    expect(randomStartOffset(2, () => 0.9999)).toBeLessThanOrEqual(29 - 2);
  });
});

describe('sanitizeSettings', () => {
  it('fills in defaults for missing or bad fields, one field at a time', () => {
    expect(sanitizeSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        difficulty: 'expert',
        category: 'cartoons',
        era: '2010s',
        startChapter: 7,
        volume: 4,
        reduceMotion: 'yes',
      }),
    ).toEqual({
      difficulty: 'expert',
      category: 'all',
      era: '2010s',
      startChapter: 0,
      volume: 1,
      reduceMotion: null,
    });
  });

  it('follows the device for reduced motion until the player chooses', () => {
    expect(wantsReducedMotion(DEFAULT_SETTINGS, true)).toBe(true);
    expect(wantsReducedMotion(DEFAULT_SETTINGS, false)).toBe(false);
    expect(wantsReducedMotion({ ...DEFAULT_SETTINGS, reduceMotion: false }, true)).toBe(false);
    expect(wantsReducedMotion({ ...DEFAULT_SETTINGS, reduceMotion: true }, false)).toBe(true);
  });
});
