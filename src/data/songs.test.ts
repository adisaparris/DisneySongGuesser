import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CATEGORIES, TIERS, eraForYear, type SeedSong, type Song } from './schema';

const read = <T>(path: string) =>
  JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as T;

const songs = read<Song[]>('../../public/data/songs.json');
const seed = new Map(read<SeedSong[]>('../../data/songs.seed.json').map((s) => [s.id, s]));

const isHttps = (url: string, host: string) => {
  const u = new URL(url);
  return u.protocol === 'https:' && (u.hostname === host || u.hostname.endsWith(`.${host}`));
};

describe('public/data/songs.json', () => {
  it('is not empty', () => {
    expect(songs.length).toBeGreaterThan(0);
  });

  it('has unique ids', () => {
    expect(new Set(songs.map((s) => s.id)).size).toBe(songs.length);
  });

  it('never maps two songs to the same recording', () => {
    expect(new Set(songs.map((s) => s.trackId)).size).toBe(songs.length);
  });

  it('has an Apple preview URL on every song', () => {
    const bad = songs.filter((s) => !s.previewUrl || !isHttps(s.previewUrl, 'apple.com'));
    expect(bad.map((s) => s.id)).toEqual([]);
  });

  it('links every song to Apple Music', () => {
    const bad = songs.filter((s) => !isHttps(s.appleMusicUrl, 'music.apple.com'));
    expect(bad.map((s) => s.id)).toEqual([]);
  });

  it('uses valid categories, tiers and eras', () => {
    for (const s of songs) {
      expect(CATEGORIES).toContain(s.category);
      expect(TIERS).toContain(s.tier);
      expect(s.era).toBe(eraForYear(s.year));
    }
  });

  it('matches the current seed (rerun npm run songs:resolve after editing it)', () => {
    const stale = songs.filter((s) => {
      const src = seed.get(s.id);
      return (
        !src ||
        src.title !== s.title ||
        src.movie !== s.movie ||
        src.year !== s.year ||
        src.category !== s.category ||
        src.tier !== s.tier ||
        src.startOffset !== s.startOffset ||
        JSON.stringify(src.aliases) !== JSON.stringify(s.aliases) ||
        JSON.stringify(src.movieAliases) !== JSON.stringify(s.movieAliases) ||
        (src.itunesTrackId !== null && src.itunesTrackId !== s.trackId)
      );
    });
    expect(stale.map((s) => s.id)).toEqual([]);
  });
});
