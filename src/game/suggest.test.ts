import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { baseMovieTitle, isMovieCorrect } from './match';
import { createMovieSuggester, createSuggester } from './suggest';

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
    for (const r of results) expect(songs.some((s) => s.movie === r.detail)).toBe(true);
  });
});

describe('createMovieSuggester', () => {
  const suggestMovie = createMovieSuggester(songs);
  const movies = (q: string) => suggestMovie(q).map((s) => s.title);

  it('lists every version of a story once, with its years', () => {
    const beauty = suggestMovie('beauty and the beast').filter(
      (s) => s.title === 'Beauty and the Beast',
    );
    expect(beauty).toEqual([{ title: 'Beauty and the Beast', detail: '1991, 1994, 2017' }]);
    expect(movies('aladdin').filter((t) => t.startsWith('Aladdin'))).toEqual(['Aladdin']);
  });

  it('keeps sequels as their own lines', () => {
    expect(movies('frozen')).toEqual(expect.arrayContaining(['Frozen', 'Frozen II']));
    expect(movies('lion king')).toEqual(
      expect.arrayContaining(['The Lion King', "The Lion King II: Simba's Pride"]),
    );
  });

  it('puts titles that start with the query first, and forgives typos', () => {
    expect(movies('moana')[0]).toBe('Moana');
    expect(movies('lion')[0]).toBe('The Lion King');
    expect(movies('frozen')[0]).toBe('Frozen');
    expect(movies('alladin')).toContain('Aladdin');
    expect(movies('incantoo')).toContain('Encanto');
  });

  it('finds movies by their aliases', () => {
    expect(movies('hsm 3')).toContain('High School Musical 3: Senior Year');
    expect(movies('101 dalmatians')).toContain('One Hundred and One Dalmatians');
  });

  it('offers an accepted answer for every song when its movie is typed', () => {
    for (const s of songs) {
      // The list shows "The Lion King", never "The Lion King (Broadway)", so that's what gets typed.
      const offered = suggestMovie(baseMovieTitle(s.movie));
      expect(
        offered.some((o) => isMovieCorrect(o.title, s)),
        `${s.id}: ${s.movie}`,
      ).toBe(true);
    }
  });
});
