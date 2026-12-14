import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { normalize } from '../game/match';
import { CATEGORIES, songId, validateSeed, type SeedSong } from './schema';

const seed = JSON.parse(
  readFileSync(new URL('../../data/songs.seed.json', import.meta.url), 'utf8'),
) as SeedSong[];

describe('data/songs.seed.json', () => {
  it('passes schema validation', () => {
    expect(validateSeed(seed)).toEqual([]);
  });

  it('uses the standard id for every song', () => {
    const odd = seed.filter((s) => s.id !== songId(s.title, s.year)).map((s) => s.id);
    expect(odd).toEqual([]);
  });

  it('covers every category', () => {
    for (const category of CATEGORIES) {
      expect(seed.some((s) => s.category === category)).toBe(true);
    }
  });

  it('gives every song title a distinct answer', () => {
    const seen = new Map<string, string>();
    const clashes: string[] = [];
    for (const s of seed) {
      for (const name of [s.title, ...s.aliases]) {
        const key = normalize(name);
        const other = seen.get(key);
        if (other && other !== s.id) clashes.push(`${s.id} ↔ ${other}`);
        seen.set(key, s.id);
      }
    }
    expect(clashes).toEqual([]);
  });
});
