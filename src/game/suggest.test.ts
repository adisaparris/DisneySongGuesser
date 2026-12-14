import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { createSuggester } from './suggest';

const songs = JSON.parse(
  readFileSync(new URL('../../public/data/songs.json', import.meta.url), 'utf8'),
) as Song[];
const suggest = createSuggester(songs);
const titles = (q: string) => suggest(q).map((s) => s.title);

describe('createSuggester', () => {
  it('returns nothing for an empty or punctuation-only query', () => {
    expect(suggest('')).toEqual([]);
    expect(suggest(' ?! ')).toEqual([]);
  });

  it('puts titles that start with the query first', () => {
    expect(titles('let it')[0]).toBe('Let It Go');
    expect(titles('hakuna')[0]).toBe('Hakuna Matata');
  });

  it('forgives typos', () => {
    expect(titles('hakuna mattata')).toContain('Hakuna Matata');
    expect(titles('colors of the wnd')).toContain('Colors of the Wind');
  });

  it('ignores a leading "the", punctuation and case', () => {
    expect(titles('BARE NECESSITIES')).toContain('The Bare Necessities');
    expect(titles('bibbidi bobbidi')).toContain('Bibbidi-Bobbidi-Boo');
  });

  it('finds songs by their aliases', () => {
    const withAlias = songs.find((s) => s.aliases.length > 0)!;
    expect(titles(withAlias.aliases[0])).toContain(withAlias.title);
  });

  it('returns each title once, with its movie, up to the limit', () => {
    const results = suggest('love');
    expect(results.length).toBeLessThanOrEqual(8);
    expect(new Set(results.map((r) => r.title)).size).toBe(results.length);
    for (const r of results) expect(r.movie).toBeTruthy();
  });
});
