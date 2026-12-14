/**
 * Autocomplete for guesses: fuzzy search over every song title, or every
 * movie and show, in the full pool (whatever the filters), so the list never
 * hints at the category. Titles and aliases are searched in their normalized
 * form, so accents, punctuation and a leading "the" don't matter.
 *
 * When naming a song, typing a movie's name also lists that movie's songs,
 * for players who know the film but not the title.
 */
import Fuse from 'fuse.js';
import { baseMovieTitle, normalize } from './match';

/** One line in the list: what a pick fills in, and a detail shown beside it. */
export type Suggestion = { title: string; detail: string };

type Entry = Suggestion & { key: string; aliasKeys: string[] };

type SongLike = {
  title: string;
  aliases: readonly string[];
  movie: string;
  movieAliases: readonly string[];
  year: number;
  tier: number;
};

/** 0 = the title starts with the query, 1 = a word in it does, 2 = anything else. */
function prefixRank(key: string, query: string): number {
  if (key.startsWith(query)) return 0;
  if (key.includes(` ${query}`)) return 1;
  return 2;
}

type Ranked = { entry: Entry; rank: number };

function rankedSearch(entries: Entry[], limit: number): (query: string) => Ranked[] {
  const fuse = new Fuse(entries, {
    keys: [
      { name: 'key', weight: 2 },
      { name: 'aliasKeys', weight: 1 },
    ],
    threshold: 0.35,
    ignoreLocation: true,
    includeScore: true,
  });

  return (q: string) =>
    fuse
      .search(q, { limit: limit * 3 })
      .map((r, i) => ({ entry: r.item, i, rank: prefixRank(r.item.key, q) }))
      // Among titles that start with the query, the shortest is the closest completion.
      .sort(
        (a, b) =>
          a.rank - b.rank ||
          (a.rank === 0 ? a.entry.key.length - b.entry.key.length : 0) ||
          a.i - b.i,
      )
      .slice(0, limit)
      .map(({ entry, rank }) => ({ entry, rank }));
}

const shown = ({ title, detail }: Entry): Suggestion => ({ title, detail });

function suggester(entries: Entry[], limit: number): (query: string) => Suggestion[] {
  const search = rankedSearch(entries, limit);
  return (query: string) => {
    const q = normalize(query);
    return q ? search(q).map((r) => shown(r.entry)) : [];
  };
}

/** A movie search lists at most this many songs: two or three movies' worth. */
export const MOVIE_SONG_LIMIT = 20;

/**
 * A shorter query brings up a movie's songs only if it's the movie's whole name
 * ("Up"), so one or two letters don't flood the list.
 */
const MOVIE_MIN_QUERY = 3;

type MovieGroup = { key: string; names: string[]; songs: Entry[] };

/** Edits (insert, delete, change a letter) to turn one string into the other. */
export function editDistance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    row = next;
  }
  return row[b.length];
}

/**
 * How well a query names a movie: 0 = its whole name or an alias, 1 = the start
 * of one, 2 = the start of a later word ("mermaid"), but only from 4 letters,
 * so "the" and "and" don't match half the list. null = no match.
 */
function movieRank(names: readonly string[], q: string): number | null {
  let best: number | null = null;
  for (const name of names) {
    const rank =
      name === q
        ? 0
        : q.length < MOVIE_MIN_QUERY
          ? null
          : name.startsWith(q)
            ? 1
            : q.length >= 4 && name.includes(` ${q}`)
              ? 2
              : null;
    if (rank !== null && (best === null || rank < best)) best = rank;
  }
  return best;
}

/**
 * Song titles, each once, with the movie beside them. The list runs: titles
 * that start with the query; then, if the query starts a movie's name or alias,
 * that movie's songs, biggest hits first; then looser title matches. A
 * misspelled movie name ("frozn") is tried only when nothing else matched.
 */
export function createSuggester(
  songs: readonly SongLike[],
  limit = 8,
): (query: string) => Suggestion[] {
  const entries = new Map<string, Entry>();
  const groups = new Map<
    string,
    { names: Set<string>; songs: { entry: Entry; tier: number; year: number }[] }
  >();
  for (const s of songs) {
    const key = normalize(s.title);
    let entry = entries.get(key);
    if (!entry) {
      entry = { title: s.title, detail: s.movie, key, aliasKeys: s.aliases.map(normalize) };
      entries.set(key, entry);
    }
    // Every version of a story counts as one movie here, as in Guess the Movie.
    const movieKey = normalize(baseMovieTitle(s.movie));
    const group = groups.get(movieKey) ?? { names: new Set([movieKey]), songs: [] };
    for (const alias of s.movieAliases) group.names.add(normalize(alias));
    if (!group.songs.some((x) => x.entry === entry)) {
      group.songs.push({ entry, tier: s.tier, year: s.year });
    }
    groups.set(movieKey, group);
  }

  const titleSearch = rankedSearch([...entries.values()], limit);
  const movies: MovieGroup[] = [...groups].map(([key, g]) => ({
    key,
    names: [...g.names],
    // A stable sort keeps the songbook's own order within a tier and year.
    songs: [...g.songs].sort((a, b) => a.tier - b.tier || a.year - b.year).map((x) => x.entry),
  }));
  const movieFuse = new Fuse(movies, { keys: ['names'], threshold: 0.3, ignoreLocation: true });

  return (query: string) => {
    const q = normalize(query);
    if (!q) return [];
    const titles = titleSearch(q);
    const strong = titles.filter((r) => r.rank <= 1).map((r) => r.entry);
    const loose = titles.filter((r) => r.rank > 1).map((r) => r.entry);

    const named = movies
      .map((movie) => ({ movie, rank: movieRank(movie.names, q) }))
      .filter((m): m is { movie: MovieGroup; rank: number } => m.rank !== null)
      .sort((a, b) => a.rank - b.rank || a.movie.key.length - b.movie.key.length)
      .map((m) => m.movie);
    let misspelled: MovieGroup[] = [];
    if (!named.length && !strong.length && q.length >= 5) {
      // Fuse finds the candidates; the fewest edits decides which is meant ("frozn": Frozen first).
      const closeness = (m: MovieGroup) => Math.min(...m.names.map((n) => editDistance(q, n)));
      misspelled = movieFuse
        .search(q, { limit: 2 })
        .map((r) => r.item)
        .sort((a, b) => closeness(a) - closeness(b));
    }

    const list: Entry[] = [];
    const add = (entry: Entry) => {
      if (!list.includes(entry)) list.push(entry);
    };
    const addSongsOf = (found: MovieGroup[]) => {
      let added = 0;
      for (const movie of found) {
        for (const entry of movie.songs) {
          if (added >= MOVIE_SONG_LIMIT) return;
          if (!list.includes(entry)) {
            list.push(entry);
            added++;
          }
        }
      }
    };

    strong.forEach(add);
    addSongsOf(named);
    // After a movie's songs, looser title matches only fill out a short list.
    for (const entry of loose) if (!named.length || list.length < limit) add(entry);
    addSongsOf(misspelled);
    return list.map(shown);
  };
}

/**
 * Movies and shows, each once: every version of a story shares one line
 * ("Beauty and the Beast" for the 1991 film, the stage show and the 2017
 * remake), with its years beside it. Aliases ("HSM 2") find it too.
 */
export function createMovieSuggester(
  songs: readonly SongLike[],
  limit = 8,
): (query: string) => Suggestion[] {
  const groups = new Map<string, { title: string; aliases: Set<string>; years: Set<number> }>();
  for (const s of songs) {
    const title = baseMovieTitle(s.movie);
    const key = normalize(title);
    const group = groups.get(key) ?? { title, aliases: new Set(), years: new Set() };
    for (const alias of s.movieAliases) group.aliases.add(normalize(alias));
    group.years.add(s.year);
    groups.set(key, group);
  }
  const entries = [...groups].map(([key, g]): Entry => {
    g.aliases.delete(key);
    return {
      title: g.title,
      detail: [...g.years].sort((a, b) => a - b).join(', '),
      key,
      aliasKeys: [...g.aliases],
    };
  });
  return suggester(entries, limit);
}
