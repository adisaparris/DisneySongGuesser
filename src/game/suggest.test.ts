import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Song } from '../data/schema';
import { baseMovieTitle, isMovieCorrect } from './match';
import { createMovieSuggester, createSuggester, editDistance, MOVIE_SONG_LIMIT } from './suggest';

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

describe('createSuggester: typing a movie lists its songs', () => {
  const songsOf = (...movies: string[]) =>
    songs.filter((s) => movies.includes(baseMovieTitle(s.movie))).map((s) => s.title);
  const movieOf = (title: string) => suggest(title).find((r) => r.title === title)?.detail;

  it('lists every song from the movie, after titles that start with the query', () => {
    const list = titles('frozen');
    expect(list[0]).toBe('Frozen Heart');
    expect(list).toEqual(expect.arrayContaining(songsOf('Frozen')));
    expect(list).toEqual(expect.arrayContaining(songsOf('Frozen II')));
    // The movie itself before its sequel.
    expect(list.indexOf('Let It Go')).toBeLessThan(list.indexOf('Into the Unknown'));
    expect(movieOf('Let It Go')).toBe('Frozen');
  });

  it('puts the biggest hits first', () => {
    const list = titles('hercules');
    const tier = (t: string) => songs.find((s) => s.title === t)!.tier;
    for (let i = 1; i < list.length; i++)
      expect(tier(list[i])).toBeGreaterThanOrEqual(tier(list[i - 1]));
  });

  it('works for every movie, on its own name', () => {
    for (const movie of new Set(songs.map((s) => baseMovieTitle(s.movie)))) {
      const list = titles(movie);
      const missing = songsOf(movie).filter((t) => !list.includes(t));
      expect(missing, movie).toEqual([]);
    }
  });

  it('matches a leading "the", aliases, and a later word of the name', () => {
    expect(titles('the lion king')).toEqual(expect.arrayContaining(songsOf('The Lion King')));
    expect(titles('hsm')).toEqual(expect.arrayContaining(songsOf('High School Musical')));
    expect(titles('101 dalmatians')).toEqual(
      expect.arrayContaining(songsOf('One Hundred and One Dalmatians')),
    );
    expect(titles('mermaid')).toEqual(expect.arrayContaining(songsOf('The Little Mermaid')));
  });

  it('forgives a misspelled movie name, closest movie first', () => {
    const list = titles('frozn');
    expect(list).toEqual(expect.arrayContaining(songsOf('Frozen')));
    expect(list.indexOf('Let It Go')).toBeLessThan(list.indexOf('Into the Unknown'));
    expect(titles('hercles')).toEqual(expect.arrayContaining(songsOf('Hercules')));
  });

  it('leaves short and everyday queries alone', () => {
    // One or two letters, or words like "the" and "and", match titles only.
    for (const q of ['a', 'le', 'the', 'and', 'love']) {
      expect(suggest(q).length, q).toBeLessThanOrEqual(8);
    }
    // A short query that is a movie's whole name still works.
    expect(titles('up')).toContain('Married Life');
    // A song title doesn't drag in a movie's songs.
    expect(titles('let it go')[0]).toBe('Let It Go');
    expect(titles('let it go').length).toBeLessThanOrEqual(8);
  });

  it('lists each title once, and never more than the cap', () => {
    for (const q of ['frozen', 'lion', 'hsm', 'mary poppins', 'beauty and the beast']) {
      const list = titles(q);
      expect(new Set(list).size, q).toBe(list.length);
      expect(list.length, q).toBeLessThanOrEqual(8 + MOVIE_SONG_LIMIT);
    }
  });
});

describe('editDistance', () => {
  it('counts single-letter edits', () => {
    expect(editDistance('frozn', 'frozen')).toBe(1);
    expect(editDistance('frozn', 'frozen ii')).toBe(4);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('same', 'same')).toBe(0);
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
